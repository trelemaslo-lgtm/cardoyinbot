-- CARD ARENA — seasonal collections, card faces, victory animations, holiday CC promos,
-- Premium room design and detailed statistics, friendlier referrals.
--
-- Run 0008_win_effect_kind.sql FIRST (separately), then this file.
--
-- * Seasonal items (New Year: 1 Dec – 15 Jan, Navro'z: 1 Mar – 5 Apr, Tashkent time) can be BOUGHT only while
--   their season runs; once bought they stay forever.
-- * Card faces and victory animations are new cosmetics, checked like the others (check_cosmetic).
-- * Holiday promo: while a row of coin_promos is active, every Stars pack gives bonus_pct % more CC.
--   The promo id travels in the invoice payload, so a payment started during the promo gets the bonus even if
--   Telegram confirms it a little after the end. Refunds take the bonus back too.
-- * Referrals: the bonus is paid when the invited friend finishes an online game OR comes back on a second day
--   (daily bonus); a friend who opened the app without the link can enter the code by hand (within 7 days).

begin;

-- ---------------------------------------------------------------- columns
alter table public.user_settings add column if not exists card_face text not null default 'face-classic' check (char_length(card_face) <= 32);
alter table public.user_settings add column if not exists win_effect text not null default 'win-confetti' check (char_length(win_effect) <= 32);
alter table public.cosmetic_items add column if not exists season text check (season is null or season in ('newyear', 'navruz'));
alter table public.star_payments add column if not exists bonus_coins integer not null default 0 check (bonus_coins >= 0);
alter table public.star_payments add column if not exists promo_id text;

create table if not exists public.coin_promos (
  id         text primary key check (id ~ '^[a-z0-9-]{2,32}$'),
  title      text not null check (char_length(title) <= 64),
  bonus_pct  integer not null check (bonus_pct between 1 and 100),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null check (ends_at > starts_at)
);
alter table public.coin_promos enable row level security;
revoke all on public.coin_promos from anon, authenticated;

-- First holiday promo. Change the dates / percent here or with a plain UPDATE in the SQL editor.
insert into public.coin_promos (id, title, bonus_pct, starts_at, ends_at) values
  ('newyear-2027', 'Новогодняя акция', 30, '2026-12-14 00:00+05', '2027-01-08 00:00+05')
on conflict (id) do nothing;

-- ---------------------------------------------------------------- seasons
create or replace function public.season_active(p_season text) returns boolean
language sql stable set search_path = public, pg_temp as $$
  select case p_season
    when 'newyear' then to_char(public.econ_today(), 'MM-DD') >= '12-01' or to_char(public.econ_today(), 'MM-DD') <= '01-15'
    when 'navruz' then to_char(public.econ_today(), 'MM-DD') between '03-01' and '04-05'
    else true end
$$;

-- When the running season stops selling (Tashkent midnight after its last day); null when not running.
create or replace function public.season_ends(p_season text) returns timestamptz
language sql stable set search_path = public, pg_temp as $$
  select case when p_season is null or not public.season_active(p_season) then null
    else (case p_season
            when 'newyear' then make_date(extract(year from public.econ_today())::integer
                                          + case when extract(month from public.econ_today()) = 12 then 1 else 0 end, 1, 16)
            else make_date(extract(year from public.econ_today())::integer, 4, 6) end)::timestamp at time zone 'Asia/Tashkent'
  end
$$;

create or replace function public.active_promo() returns public.coin_promos
language sql stable set search_path = public, pg_temp as $$
  select * from public.coin_promos where now() >= starts_at and now() < ends_at order by bonus_pct desc limit 1
$$;

-- For the Worker when it makes a Stars invoice.
create or replace function public.get_coin_promo() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when p.id is null then null
    else jsonb_build_object('id', p.id, 'title', p.title, 'bonusPct', p.bonus_pct, 'endsAt', p.ends_at) end
  from public.active_promo() p
$$;

-- ---------------------------------------------------------------- catalogue
insert into public.cosmetic_items (id, kind, title, unlock_rule, sort_order, price_cc, premium, season) values
  ('newyear',        'card_back',  'Новогодняя',        '{}', 80,  1000, false, 'newyear'),
  ('navruz',         'card_back',  'Навруз',            '{}', 82,  1000, false, 'navruz'),
  ('winter',         'table',      'Зимняя сказка',     '{}', 194, 800,  false, 'newyear'),
  ('spring',         'table',      'Весенний сад',      '{}', 196, 800,  false, 'navruz'),
  ('face-classic',   'card_face',  'Классика',          '{"level": 1}', 400, null, false, null),
  ('face-newyear',   'card_face',  'Новогодние',        '{}', 402, 1500, false, 'newyear'),
  ('face-navruz',    'card_face',  'Навруз',            '{}', 404, 1500, false, 'navruz'),
  ('face-royal',     'card_face',  'Королевские',       '{}', 410, null, true,  null),
  ('win-confetti',   'win_effect', 'Конфетти',          '{"level": 1}', 500, null, false, null),
  ('win-fireworks',  'win_effect', 'Салют',             '{}', 502, 900,  false, null),
  ('win-gold',       'win_effect', 'Золотой дождь',     '{}', 504, 1400, false, null),
  ('win-snow',       'win_effect', 'Снегопад',          '{}', 506, 700,  false, 'newyear'),
  ('win-tulips',     'win_effect', 'Тюльпаны',          '{}', 508, 700,  false, 'navruz'),
  ('win-cards',      'win_effect', 'Карточный вихрь',   '{}', 520, null, true,  null),
  ('win-crown',      'win_effect', 'Корона чемпиона',   '{}', 522, null, true,  null)
on conflict (id) do update set kind = excluded.kind, title = excluded.title, unlock_rule = excluded.unlock_rule,
  sort_order = excluded.sort_order, price_cc = excluded.price_cc, premium = excluded.premium, season = excluded.season;

-- ---------------------------------------------------------------- me & settings
create or replace function public.get_me(p_user_id uuid) returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'user', jsonb_build_object(
      'id', u.id, 'telegramId', u.telegram_id, 'username', u.username,
      'firstName', u.first_name, 'lastName', u.last_name, 'photoUrl', u.photo_url,
      'xp', u.xp, 'level', u.level, 'createdAt', u.created_at,
      'coins', u.coins, 'premiumUntil', case when u.premium_until > now() then u.premium_until end,
      'refCode', u.ref_code,
      'isBanned', u.is_banned),
    'settings', jsonb_build_object(
      'theme', s.theme, 'language', s.language, 'sound', s.sound, 'haptics', s.haptics,
      'notifications', s.notifications, 'cardSkin', s.card_skin, 'tableSkin', s.table_skin,
      'avatarFrame', s.avatar_frame, 'title', s.title_id, 'cardFace', s.card_face, 'winEffect', s.win_effect,
      'fourColorSuits', s.four_color_suits),
    'owned', coalesce((select jsonb_agg(item_id order by item_id) from public.user_cosmetics where user_id = u.id), '[]'::jsonb),
    'stats', coalesce((
      select jsonb_agg(jsonb_build_object(
        'gameType', st.game_type, 'played', st.played, 'wins', st.wins, 'losses', st.losses,
        'draws', st.draws, 'rating', st.rating, 'bestStreak', st.best_streak,
        'currentStreak', st.current_streak) order by st.game_type)
      from public.user_statistics st where st.user_id = u.id), '[]'::jsonb)
  )
  from public.users u
  join public.user_settings s on s.user_id = u.id
  where u.id = p_user_id
$$;

create or replace function public.update_user_settings(p_user_id uuid, p_patch jsonb) returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if p_patch ? 'cardSkin' then
    perform public.check_cosmetic(p_user_id, p_patch->>'cardSkin', 'card_back');
  end if;
  if p_patch ? 'tableSkin' then
    perform public.check_cosmetic(p_user_id, p_patch->>'tableSkin', 'table');
  end if;
  if p_patch ? 'avatarFrame' and p_patch->>'avatarFrame' <> 'none' then
    perform public.check_cosmetic(p_user_id, p_patch->>'avatarFrame', 'avatar_frame');
  end if;
  if p_patch ? 'title' and p_patch->>'title' <> 'none' then
    perform public.check_cosmetic(p_user_id, p_patch->>'title', 'title');
  end if;
  if p_patch ? 'cardFace' then
    perform public.check_cosmetic(p_user_id, p_patch->>'cardFace', 'card_face');
  end if;
  if p_patch ? 'winEffect' then
    perform public.check_cosmetic(p_user_id, p_patch->>'winEffect', 'win_effect');
  end if;

  update public.user_settings set
    theme            = coalesce(p_patch->>'theme', theme),
    language         = coalesce(p_patch->>'language', language),
    sound            = coalesce((p_patch->>'sound')::boolean, sound),
    haptics          = coalesce((p_patch->>'haptics')::boolean, haptics),
    notifications    = coalesce((p_patch->>'notifications')::boolean, notifications),
    card_skin        = coalesce(p_patch->>'cardSkin', card_skin),
    table_skin       = coalesce(p_patch->>'tableSkin', table_skin),
    avatar_frame     = coalesce(p_patch->>'avatarFrame', avatar_frame),
    title_id         = coalesce(p_patch->>'title', title_id),
    card_face        = coalesce(p_patch->>'cardFace', card_face),
    win_effect       = coalesce(p_patch->>'winEffect', win_effect),
    four_color_suits = coalesce((p_patch->>'fourColorSuits')::boolean, four_color_suits)
  where user_id = p_user_id;
  if not found then
    raise exception 'settings not found' using errcode = 'P0002';
  end if;
  return public.get_me(p_user_id);
end $$;

-- Lobby/ticket card: adds the victory animation others see, and — Premium only — the table the player's
-- rooms are decorated with ("room design").
create or replace function public.get_player_card(p_user_id uuid, p_game public.game_type) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', u.id, 'firstName', u.first_name, 'photoUrl', u.photo_url, 'level', u.level,
                            'rating', coalesce(s.rating, 1000), 'isBanned', u.is_banned,
                            'premium', coalesce(u.premium_until > now(), false),
                            'frame', public.effective_cosmetic(u.id, st.avatar_frame, 'avatar_frame'),
                            'title', public.effective_cosmetic(u.id, st.title_id, 'title'),
                            'win', coalesce(nullif(public.effective_cosmetic(u.id, st.win_effect, 'win_effect'), 'none'), 'win-confetti'),
                            'felt', case when u.premium_until > now() then public.effective_cosmetic(u.id, st.table_skin, 'table') end)
  from public.users u
  left join public.user_statistics s on s.user_id = u.id and s.game_type = p_game
  left join public.user_settings st on st.user_id = u.id
  where u.id = p_user_id
$$;

-- ---------------------------------------------------------------- shop
create or replace function public.get_shop(p_user_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'coins', u.coins,
    'premiumUntil', case when u.premium_until > now() then u.premium_until end,
    'plans', jsonb_build_array(
      jsonb_build_object('id', 'week', 'days', 7, 'price', 900),
      jsonb_build_object('id', 'month', 'days', 30, 'price', 3000)),
    'promo', (select case when p.id is null then null else jsonb_build_object('id', p.id, 'title', p.title,
                       'bonusPct', p.bonus_pct, 'endsAt', p.ends_at) end from public.active_promo() p),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'kind', c.kind, 'title', c.title, 'price', c.price_cc, 'premium', c.premium,
        'minLevel', coalesce((c.unlock_rule->>'level')::integer, 1),
        'season', c.season, 'seasonActive', public.season_active(c.season), 'seasonEnds', public.season_ends(c.season),
        'status', public.cosmetic_status(u.id, c.id, c.kind)) order by c.sort_order)
      from public.cosmetic_items c), '[]'::jsonb))
  from public.users u where u.id = p_user_id
$$;

create or replace function public.buy_item(p_user_id uuid, p_item text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_price integer; v_season text;
begin
  select price_cc, season into v_price, v_season from public.cosmetic_items where id = p_item and not premium and price_cc is not null;
  if v_price is null then
    raise exception 'not_for_sale' using errcode = 'P0001';
  end if;
  if not public.season_active(v_season) then
    raise exception 'season_over' using errcode = 'P0001';
  end if;
  begin
    insert into public.user_cosmetics (user_id, item_id) values (p_user_id, p_item);
  exception when unique_violation then
    raise exception 'already_owned' using errcode = 'P0001';
  end;
  perform public.add_coins(p_user_id, -v_price, 'shop', p_item);
  return public.get_shop(p_user_id);
end $$;

-- ---------------------------------------------------------------- Stars payments with a promo bonus
drop function if exists public.credit_star_purchase(uuid, bigint, text, integer, text);
create or replace function public.credit_star_purchase(
  p_user_id uuid, p_telegram_id bigint, p_pack text, p_stars integer, p_charge_id text, p_promo text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_pack record;
  v_bonus integer := 0;
  v_promo text;
  v_balance bigint;
begin
  select * into v_pack from public.star_pack(p_pack);
  if v_pack.stars is null or v_pack.stars <> p_stars then
    raise exception 'bad_pack' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.users where id = p_user_id and telegram_id = p_telegram_id) then
    raise exception 'buyer_mismatch' using errcode = 'P0001';
  end if;
  -- The promo named in the invoice counts if it was running when the invoice was made (2 h grace for payment).
  select id, floor(v_pack.coins * bonus_pct / 100.0)::integer into v_promo, v_bonus
  from public.coin_promos where id = p_promo and now() >= starts_at and now() < ends_at + interval '2 hours';
  v_bonus := coalesce(v_bonus, 0);
  insert into public.star_payments (charge_id, user_id, pack, stars, coins, bonus_coins, promo_id)
  values (p_charge_id, p_user_id, p_pack, p_stars, v_pack.coins, v_bonus, v_promo)
  on conflict (charge_id) do nothing;
  if not found then
    return jsonb_build_object('duplicate', true, 'coins', (select coins from public.users where id = p_user_id));
  end if;
  v_balance := public.add_coins(p_user_id, v_pack.coins + v_bonus, 'purchase', p_charge_id);
  return jsonb_build_object('duplicate', false, 'credited', v_pack.coins + v_bonus, 'bonus', v_bonus, 'coins', v_balance);
end $$;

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
  select least(p.coins + p.bonus_coins, coins)::integer into v_take from public.users where id = p.user_id for update;
  if v_take > 0 then
    perform public.add_coins(p.user_id, -v_take, 'refund', p_charge_id);
  end if;
  return jsonb_build_object('refunded', true, 'taken', v_take);
end $$;

-- ---------------------------------------------------------------- referrals
-- Pays the referral bonus once, when the invited friend has shown real activity.
create or replace function public.pay_referral(p_user_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_inviter uuid; v_rewarded_at timestamptz;
begin
  select referred_by, referral_rewarded_at into v_inviter, v_rewarded_at from public.users where id = p_user_id for update;
  if v_inviter is null or v_rewarded_at is not null then return; end if;
  update public.users set referral_rewarded_at = now() where id = p_user_id;
  if (select count(*) from public.users where referred_by = v_inviter and referral_rewarded_at is not null) <= 50 then
    perform public.add_coins(v_inviter, 100, 'referral', p_user_id::text);
  end if;
  perform public.add_coins(p_user_id, 50, 'referral_welcome', v_inviter::text);
end $$;

-- Link (at login) or code typed by hand: an account at most 7 days old, with no online games yet.
create or replace function public.apply_referral(p_user_id uuid, p_code text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_inviter uuid;
begin
  select id into v_inviter from public.users where ref_code = lower(p_code) and not is_banned;
  if v_inviter is null or v_inviter = p_user_id then return false; end if;
  update public.users u set referred_by = v_inviter
  where u.id = p_user_id and u.referred_by is null and u.created_at > now() - interval '7 days'
    and not exists (select 1 from public.game_history_players where user_id = p_user_id)
    and (select referred_by from public.users where id = v_inviter) is distinct from p_user_id;
  if found and (select coalesce(total_days, 0) from public.daily_bonus where user_id = p_user_id) >= 2 then
    perform public.pay_referral(p_user_id);
  end if;
  return found;
end $$;

-- Why a typed code was not accepted (the app shows a precise message).
create or replace function public.enter_referral_code(p_user_id uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u public.users; v_inviter uuid;
begin
  select * into u from public.users where id = p_user_id;
  if u.referred_by is not null then raise exception 'already_referred' using errcode = 'P0001'; end if;
  select id into v_inviter from public.users where ref_code = lower(p_code) and not is_banned;
  if v_inviter is null then raise exception 'bad_code' using errcode = 'P0001'; end if;
  if v_inviter = p_user_id then raise exception 'own_code' using errcode = 'P0001'; end if;
  if u.created_at <= now() - interval '7 days' or exists (select 1 from public.game_history_players where user_id = p_user_id) then
    raise exception 'referral_too_late' using errcode = 'P0001';
  end if;
  if not public.apply_referral(p_user_id, p_code) then raise exception 'bad_code' using errcode = 'P0001'; end if;
  return public.get_wallet(p_user_id);
end $$;

create or replace function public.claim_daily(p_user_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  d public.daily_bonus;
  v_today date := public.econ_today();
  v_day integer;
  v_reward integer;
  v_total integer;
begin
  perform 1 from public.users where id = p_user_id for update;
  select * into d from public.daily_bonus where user_id = p_user_id;
  if found and d.last_day = v_today then
    raise exception 'daily_claimed' using errcode = 'P0001';
  end if;
  v_day := case when found and d.last_day = v_today - 1 then (d.streak % 7) + 1 else 1 end;
  v_reward := public.econ_daily_reward(v_day) * case when public.is_premium_active(p_user_id) then 2 else 1 end;
  insert into public.daily_bonus as b (user_id, last_day, streak, total_days) values (p_user_id, v_today, v_day, 1)
  on conflict (user_id) do update set last_day = v_today, streak = v_day, total_days = b.total_days + 1
  returning total_days into v_total;
  perform public.add_coins(p_user_id, v_reward, 'daily', v_today::text);
  -- An invited friend who comes back on a second day counts as active.
  if v_total >= 2 then perform public.pay_referral(p_user_id); end if;
  return public.get_wallet(p_user_id) || jsonb_build_object('reward', v_reward);
end $$;

create or replace function public.on_game_player_recorded() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rated boolean;
  v_base integer;
  v_today_sum integer;
  v_cap constant integer := 300;
  v_amount integer;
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
    perform public.pay_referral(new.user_id);
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- Premium: detailed statistics
create or replace function public.get_detailed_stats(p_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_premium_active(p_user_id) then
    raise exception 'premium_required' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'games', coalesce((select jsonb_agg(jsonb_build_object(
        'gameType', st.game_type, 'played', st.played, 'wins', st.wins, 'losses', st.losses, 'draws', st.draws,
        'rating', st.rating, 'bestStreak', st.best_streak, 'currentStreak', st.current_streak) order by st.played desc)
      from public.user_statistics st where st.user_id = p_user_id), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(jsonb_build_object(
        'at', r.finished_at, 'gameType', r.game_type, 'result', r.result, 'rated', r.rated,
        'ratingBefore', r.rating_before, 'ratingAfter', r.rating_after, 'players', r.player_count) order by r.finished_at desc)
      from (select h.finished_at, h.game_type, h.rated, h.player_count, gp.result, gp.rating_before, gp.rating_after
            from public.game_history_players gp join public.game_history h on h.id = gp.game_id
            where gp.user_id = p_user_id order by h.finished_at desc limit 40) r), '[]'::jsonb),
    'periods', (select jsonb_build_object(
        'week', jsonb_build_object('played', count(*) filter (where h.finished_at > now() - interval '7 days'),
                                   'wins', count(*) filter (where h.finished_at > now() - interval '7 days' and gp.result = 'win')),
        'month', jsonb_build_object('played', count(*) filter (where h.finished_at > now() - interval '30 days'),
                                    'wins', count(*) filter (where h.finished_at > now() - interval '30 days' and gp.result = 'win')),
        'all', jsonb_build_object('played', count(*), 'wins', count(*) filter (where gp.result = 'win')))
      from public.game_history_players gp join public.game_history h on h.id = gp.game_id where gp.user_id = p_user_id),
    'opponents', coalesce((select jsonb_agg(o order by (o->>'games')::integer desc) from (
        select jsonb_build_object('firstName', u.first_name, 'photoUrl', u.photo_url, 'games', count(*),
                                  'wins', count(*) filter (where me.result = 'win')) o
        from public.game_history_players me
        join public.game_history_players other on other.game_id = me.game_id and other.user_id <> me.user_id
        join public.users u on u.id = other.user_id
        where me.user_id = p_user_id
        group by u.id, u.first_name, u.photo_url
        order by count(*) desc limit 5) x), '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------- lockdown
do $$
declare f text;
begin
  foreach f in array array[
    'public.season_active(text)',
    'public.season_ends(text)',
    'public.active_promo()',
    'public.get_coin_promo()',
    'public.get_me(uuid)',
    'public.update_user_settings(uuid, jsonb)',
    'public.get_player_card(uuid, public.game_type)',
    'public.get_shop(uuid)',
    'public.buy_item(uuid, text)',
    'public.credit_star_purchase(uuid, bigint, text, integer, text, text)',
    'public.refund_star_purchase(text)',
    'public.pay_referral(uuid)',
    'public.apply_referral(uuid, text)',
    'public.enter_referral_code(uuid, text)',
    'public.claim_daily(uuid)',
    'public.on_game_player_recorded()',
    'public.get_detailed_stats(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', f);
    end if;
  end loop;
end $$;

commit;

notify pgrst, 'reload schema';
