-- CARD ARENA — CardCoin packs for Telegram Stars, smaller referral bonus.
--
-- * CardCoin can now also be bought with Telegram Stars (currency XTR, the only way Telegram allows a
--   Mini App to sell digital goods). It still buys cosmetics and Premium only: it cannot be transferred,
--   cashed out or bet, and no game result depends on it.
-- * The Worker credits a purchase only after Telegram reports `successful_payment` to the bot webhook.
--   This function checks the pack, the amount and the buyer again, and each Telegram charge id is
--   credited once. A refund takes the coins back (as many as are left).
-- * Referral bonus lowered: 100 CC to the inviter, 50 CC to the invited friend.

begin;

alter table public.coin_ledger drop constraint if exists coin_ledger_reason_check;
alter table public.coin_ledger add constraint coin_ledger_reason_check
  check (reason in ('game', 'daily', 'referral', 'referral_welcome', 'achievement', 'shop', 'premium', 'admin', 'purchase', 'refund'));

create table if not exists public.star_payments (
  charge_id   text primary key check (char_length(charge_id) between 1 and 128),
  user_id     uuid not null references public.users (id) on delete cascade,
  pack        text not null,
  stars       integer not null check (stars > 0),
  coins       integer not null check (coins > 0),
  created_at  timestamptz not null default now(),
  refunded_at timestamptz
);
create index if not exists star_payments_user_idx on public.star_payments (user_id, created_at desc);
alter table public.star_payments enable row level security;
revoke all on public.star_payments from anon, authenticated;

-- Keep in sync with COIN_PACKS in packages/shared-types/src/economy.ts.
create or replace function public.star_pack(p_pack text, out stars integer, out coins integer)
language sql immutable as $$
  select x.stars, x.coins from (values
    ('cc500', 50, 500), ('cc1100', 100, 1100), ('cc3000', 250, 3000),
    ('cc6500', 500, 6500), ('cc14000', 1000, 14000), ('cc37500', 2500, 37500)
  ) as x(id, stars, coins) where x.id = p_pack
$$;

-- Called by the Worker for a `successful_payment` the bot webhook received (authenticated by its secret).
create or replace function public.credit_star_purchase(
  p_user_id uuid, p_telegram_id bigint, p_pack text, p_stars integer, p_charge_id text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_pack record;
  v_balance bigint;
begin
  select * into v_pack from public.star_pack(p_pack);
  if v_pack.stars is null or v_pack.stars <> p_stars then
    raise exception 'bad_pack' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.users where id = p_user_id and telegram_id = p_telegram_id) then
    raise exception 'buyer_mismatch' using errcode = 'P0001';
  end if;
  insert into public.star_payments (charge_id, user_id, pack, stars, coins)
  values (p_charge_id, p_user_id, p_pack, p_stars, v_pack.coins)
  on conflict (charge_id) do nothing;
  if not found then
    return jsonb_build_object('duplicate', true, 'coins', (select coins from public.users where id = p_user_id));
  end if;
  v_balance := public.add_coins(p_user_id, v_pack.coins, 'purchase', p_charge_id);
  return jsonb_build_object('duplicate', false, 'credited', v_pack.coins, 'coins', v_balance);
end $$;

-- A refunded Stars payment takes the coins back (never below zero: what was already spent stays spent).
create or replace function public.refund_star_purchase(p_charge_id text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  p public.star_payments;
  v_take integer;
begin
  update public.star_payments set refunded_at = now()
  where charge_id = p_charge_id and refunded_at is null
  returning * into p;
  if not found then return jsonb_build_object('refunded', false); end if;
  select least(p.coins, coins)::integer into v_take from public.users where id = p.user_id for update;
  if v_take > 0 then
    perform public.add_coins(p.user_id, -v_take, 'refund', p_charge_id);
  end if;
  return jsonb_build_object('refunded', true, 'taken', v_take);
end $$;

-- Smaller referral bonus (was 300 / 150).
create or replace function public.on_game_player_recorded() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rated boolean;
  v_base integer;
  v_today_sum integer;
  v_cap constant integer := 300;
  v_amount integer;
  v_inviter uuid;
  v_rewarded_at timestamptz;
begin
  select rated into v_rated from public.game_history where id = new.game_id;
  v_base := case new.result
    when 'win' then case when v_rated then 20 else 6 end
    when 'draw' then case when v_rated then 10 else 3 end
    when 'loss' then case when v_rated then 5 else 2 end
    else 0 end;
  if v_base > 0 then
    if public.is_premium_active(new.user_id) then v_base := ceil(v_base * 1.5)::integer; end if;
    select coalesce(sum(delta), 0) into v_today_sum from public.coin_ledger
    where user_id = new.user_id and reason = 'game'
      and created_at >= (public.econ_today()::timestamp at time zone 'Asia/Tashkent');
    v_amount := least(v_base, v_cap - v_today_sum);
    if v_amount > 0 then
      perform public.add_coins(new.user_id, v_amount, 'game', new.game_id::text);
    end if;
  end if;

  if new.result <> 'abandoned' then
    select referred_by, referral_rewarded_at into v_inviter, v_rewarded_at from public.users where id = new.user_id for update;
    if v_inviter is not null and v_rewarded_at is null then
      update public.users set referral_rewarded_at = now() where id = new.user_id;
      if (select count(*) from public.users where referred_by = v_inviter and referral_rewarded_at is not null) <= 50 then
        perform public.add_coins(v_inviter, 100, 'referral', new.user_id::text);
      end if;
      perform public.add_coins(new.user_id, 50, 'referral_welcome', v_inviter::text);
    end if;
  end if;
  return new;
end $$;


do $$
declare f text;
begin
  foreach f in array array[
    'public.credit_star_purchase(uuid, bigint, text, integer, text)',
    'public.refund_star_purchase(text)',
    'public.on_game_player_recorded()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', f);
    end if;
  end loop;
end $$;

commit;

notify pgrst, 'reload schema';
