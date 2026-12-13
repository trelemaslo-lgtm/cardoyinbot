-- CARD ARENA — CardCoin (CC), daily login bonus, referrals, shop, premium and tiered achievements.
--
-- CardCoin is an in-game reward currency:
--   * it is EARNED only (online games, daily bonus, invited friends, achievements);
--   * it is NEVER sold for real money, cannot be transferred between players and cannot be bet;
--   * it is spent only on cosmetics and on Premium (cosmetic perks, no gameplay advantage).
-- Every balance change goes through add_coins() and is written to coin_ledger.
-- All functions are SECURITY DEFINER and executable ONLY by service_role (the Cloudflare Worker).

begin;

-- ---------------------------------------------------------------- columns
alter table public.users add column if not exists coins bigint not null default 0;
alter table public.users add column if not exists premium_until timestamptz;
alter table public.users add column if not exists ref_code text;
alter table public.users add column if not exists referred_by uuid references public.users (id) on delete set null;
alter table public.users add column if not exists referral_rewarded_at timestamptz;
do $$ begin
  alter table public.users add constraint users_coins_nonneg check (coins >= 0);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.users add constraint users_not_self_referred check (referred_by is distinct from id);
exception when duplicate_object then null; end $$;
update public.users set ref_code = encode(gen_random_bytes(5), 'hex') where ref_code is null;
alter table public.users alter column ref_code set default encode(gen_random_bytes(5), 'hex');
alter table public.users alter column ref_code set not null;
create unique index if not exists users_ref_code_uidx on public.users (ref_code);
create index if not exists users_referred_by_idx on public.users (referred_by) where referred_by is not null;

alter table public.user_settings add column if not exists avatar_frame text not null default 'none' check (char_length(avatar_frame) <= 32);
alter table public.user_settings add column if not exists title_id text not null default 'none' check (char_length(title_id) <= 32);

alter table public.cosmetic_items add column if not exists price_cc integer check (price_cc is null or price_cc > 0);
alter table public.cosmetic_items add column if not exists premium boolean not null default false;

-- ---------------------------------------------------------------- tables
create table if not exists public.coin_ledger (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references public.users (id) on delete cascade,
  delta         integer not null check (delta <> 0),
  reason        text not null check (reason in ('game', 'daily', 'referral', 'referral_welcome', 'achievement', 'shop', 'premium', 'admin')),
  ref           text check (char_length(ref) <= 96),
  balance_after bigint not null check (balance_after >= 0),
  created_at    timestamptz not null default now()
);
-- One credit per (user, reason, ref): retried calls never pay twice.
create unique index if not exists coin_ledger_once_uidx on public.coin_ledger (user_id, reason, ref) where ref is not null;
create index if not exists coin_ledger_user_idx on public.coin_ledger (user_id, created_at desc);

create table if not exists public.daily_bonus (
  user_id    uuid primary key references public.users (id) on delete cascade,
  last_day   date not null,
  streak     smallint not null check (streak between 1 and 7),
  total_days integer not null default 1 check (total_days >= 0)
);

create table if not exists public.achievement_tracks (
  id          text primary key check (id ~ '^[a-z0-9_]{2,48}$'),
  title       text not null,
  description text not null,
  icon        text not null default 'trophy',
  metric      text not null check (metric in ('wins', 'played', 'streak', 'level', 'rating', 'referrals', 'daily')),
  game_type   public.game_type,
  thresholds  integer[] not null check (array_length(thresholds, 1) = 7),
  sort_order  integer not null default 0
);

create table if not exists public.user_track_claims (
  user_id    uuid not null references public.users (id) on delete cascade,
  track_id   text not null references public.achievement_tracks (id) on delete cascade,
  tier       smallint not null default 0 check (tier between 0 and 7),
  updated_at timestamptz not null default now(),
  primary key (user_id, track_id)
);

alter table public.coin_ledger        enable row level security;
alter table public.daily_bonus        enable row level security;
alter table public.achievement_tracks enable row level security;
alter table public.user_track_claims  enable row level security;
revoke all on public.coin_ledger, public.daily_bonus, public.achievement_tracks, public.user_track_claims from anon, authenticated;

-- ---------------------------------------------------------------- catalogue
insert into public.cosmetic_items (id, kind, title, unlock_rule, sort_order, price_cc, premium) values
  ('dragon',          'card_back',    'Дракон',          '{}', 60,  600,  false),
  ('galaxy',          'card_back',    'Галактика',       '{}', 62,  900,  false),
  ('pharaoh',         'card_back',    'Фараон',          '{}', 64,  1200, false),
  ('aurora',          'card_back',    'Северное сияние', '{}', 70,  null, true),
  ('diamond',         'card_back',    'Бриллиант',       '{}', 72,  null, true),
  ('king',            'card_back',    'Королевская',     '{}', 74,  null, true),
  ('ruby',            'table',        'Рубин',           '{}', 180, 500,  false),
  ('ocean',           'table',        'Океан',           '{}', 182, 800,  false),
  ('velvet-gold',     'table',        'Золотой бархат',  '{}', 190, null, true),
  ('cosmos',          'table',        'Космос',          '{}', 192, null, true),
  ('frame-silver',    'avatar_frame', 'Серебро',         '{}', 210, 400,  false),
  ('frame-neon',      'avatar_frame', 'Неон',            '{}', 212, 700,  false),
  ('frame-gold',      'avatar_frame', 'Золото',          '{}', 220, null, true),
  ('frame-royal',     'avatar_frame', 'Корона',          '{}', 222, null, true),
  ('frame-diamond',   'avatar_frame', 'Бриллиант',       '{}', 224, null, true),
  ('title-rookie',    'title',        'Новичок',         '{"level": 1}',  310, null, false),
  ('title-strategist','title',        'Стратег',         '{"level": 5}',  312, null, false),
  ('title-master',    'title',        'Мастер карт',     '{"level": 15}', 314, null, false),
  ('title-veteran',   'title',        'Ветеран',         '{"level": 25}', 316, null, false),
  ('title-legend',    'title',        'Легенда',         '{}', 320, 1500, false),
  ('title-premium',   'title',        'Премиум',         '{}', 330, null, true),
  ('title-king',      'title',        'Король стола',    '{}', 332, null, true)
on conflict (id) do update set kind = excluded.kind, title = excluded.title, unlock_rule = excluded.unlock_rule,
  sort_order = excluded.sort_order, price_cc = excluded.price_cc, premium = excluded.premium;

insert into public.achievement_tracks (id, title, description, icon, metric, game_type, thresholds, sort_order) values
  ('wins_total',    'Победитель',     'Победы в онлайн-партиях',        'trophy',   'wins',      null,       '{1,10,50,150,400,1000,2500}', 10),
  ('games_total',   'Завсегдатай',    'Сыгранные онлайн-партии',        'cards',    'played',    null,       '{5,25,100,300,750,1500,3000}', 20),
  ('durak_wins',    'Мастер Дурака',  'Победы в Дурака',                'crown',    'wins',      'durak',    '{1,10,30,75,150,300,600}', 30),
  ('kozel_wins',    'Козырной',       'Победы в Козла',                 'users',    'wins',      'kozel',    '{1,10,30,75,150,300,600}', 40),
  ('g108_wins',     'Счёт 108',       'Победы в 108',                   'star',     'wins',      'game108',  '{1,10,30,75,150,300,600}', 50),
  ('thousand_wins', 'Тысячник',       'Победы в Тысячу',                'medal',    'wins',      'thousand', '{1,10,30,75,150,300,600}', 60),
  ('streak',        'Неудержимый',    'Лучшая серия побед подряд',      'flame',    'streak',    null,       '{2,3,5,7,10,15,20}', 70),
  ('level',         'Опыт',           'Уровень игрока',                 'sparkles', 'level',     null,       '{2,5,10,20,35,50,75}', 80),
  ('rating',        'Рейтинг',        'Лучший рейтинг в любой игре',    'trending', 'rating',    null,       '{1100,1200,1300,1450,1600,1800,2000}', 90),
  ('referrals',     'Душа компании',  'Приглашённые друзья',            'gift',     'referrals', null,       '{1,3,5,10,20,35,50}', 100),
  ('daily',         'Постоянство',    'Дни с ежедневным бонусом',       'calendar', 'daily',     null,       '{3,7,14,30,60,120,365}', 110)
on conflict (id) do update set title = excluded.title, description = excluded.description, icon = excluded.icon,
  metric = excluded.metric, game_type = excluded.game_type, thresholds = excluded.thresholds, sort_order = excluded.sort_order;

-- ---------------------------------------------------------------- constants
-- Keep in sync with packages/shared-types/src/economy.ts (display only; these values are authoritative).
create or replace function public.econ_tier_reward(p_tier integer) returns integer
language sql immutable as $$ select (array[50, 100, 200, 400, 800, 1500, 3000])[p_tier] $$;

create or replace function public.econ_daily_reward(p_day integer) returns integer
language sql immutable as $$ select (array[50, 60, 70, 80, 100, 120, 250])[p_day] $$;

create or replace function public.econ_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Tashkent')::date $$;

create or replace function public.is_premium_active(p_user_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select premium_until > now() from public.users where id = p_user_id), false)
$$;

-- ---------------------------------------------------------------- coins
-- The only way to change a balance. With a ref the call is idempotent: a repeat returns null and changes nothing.
create or replace function public.add_coins(p_user_id uuid, p_delta integer, p_reason text, p_ref text) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_balance bigint;
begin
  if p_delta = 0 then return null; end if;
  if p_ref is not null and exists (select 1 from public.coin_ledger where user_id = p_user_id and reason = p_reason and ref = p_ref) then
    return null;
  end if;
  update public.users set coins = coins + p_delta where id = p_user_id and coins + p_delta >= 0
  returning coins into v_balance;
  if v_balance is null then
    raise exception 'not_enough_coins' using errcode = 'P0001';
  end if;
  insert into public.coin_ledger (user_id, delta, reason, ref, balance_after)
  values (p_user_id, p_delta, p_reason, p_ref, v_balance);
  return v_balance;
end $$;

-- ---------------------------------------------------------------- cosmetics
-- 'ok' | 'unknown' | 'locked' (level) | 'not_owned' (buy it) | 'premium_required'
create or replace function public.cosmetic_status(p_user_id uuid, p_item text, p_kind public.cosmetic_kind) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c public.cosmetic_items;
begin
  select * into c from public.cosmetic_items where id = p_item and kind = p_kind;
  if not found then return 'unknown'; end if;
  if c.premium then
    return case when public.is_premium_active(p_user_id) then 'ok' else 'premium_required' end;
  end if;
  if c.price_cc is not null then
    return case when exists (select 1 from public.user_cosmetics where user_id = p_user_id and item_id = p_item) then 'ok' else 'not_owned' end;
  end if;
  if coalesce((c.unlock_rule->>'level')::integer, 1) > (select level from public.users where id = p_user_id) then
    return 'locked';
  end if;
  return 'ok';
end $$;

create or replace function public.check_cosmetic(p_user_id uuid, p_item text, p_kind public.cosmetic_kind) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v text := public.cosmetic_status(p_user_id, p_item, p_kind);
begin
  if v = 'unknown' then raise exception 'unknown_skin' using errcode = 'P0001'; end if;
  if v = 'locked' then raise exception 'skin_locked' using errcode = 'P0001'; end if;
  if v = 'not_owned' then raise exception 'not_owned' using errcode = 'P0001'; end if;
  if v = 'premium_required' then raise exception 'premium_required' using errcode = 'P0001'; end if;
end $$;

-- What other players see: the frame/title only while the owner may still use it (e.g. Premium not expired).
create or replace function public.effective_cosmetic(p_user_id uuid, p_item text, p_kind public.cosmetic_kind) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case when p_item is null or p_item = 'none' then 'none'
              when public.cosmetic_status(p_user_id, p_item, p_kind) = 'ok' then p_item else 'none' end
$$;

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
      'avatarFrame', s.avatar_frame, 'title', s.title_id,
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
    four_color_suits = coalesce((p_patch->>'fourColorSuits')::boolean, four_color_suits)
  where user_id = p_user_id;
  if not found then
    raise exception 'settings not found' using errcode = 'P0002';
  end if;
  return public.get_me(p_user_id);
end $$;

-- Lobby/ticket card: adds Premium and the frame/title other players are allowed to see.
create or replace function public.get_player_card(p_user_id uuid, p_game public.game_type) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', u.id, 'firstName', u.first_name, 'photoUrl', u.photo_url, 'level', u.level,
                            'rating', coalesce(s.rating, 1000), 'isBanned', u.is_banned,
                            'premium', coalesce(u.premium_until > now(), false),
                            'frame', public.effective_cosmetic(u.id, st.avatar_frame, 'avatar_frame'),
                            'title', public.effective_cosmetic(u.id, st.title_id, 'title'))
  from public.users u
  left join public.user_statistics s on s.user_id = u.id and s.game_type = p_game
  left join public.user_settings st on st.user_id = u.id
  where u.id = p_user_id
$$;

-- ---------------------------------------------------------------- wallet
create or replace function public.get_wallet(p_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  u public.users;
  d public.daily_bonus;
  v_today date := public.econ_today();
  v_streak integer := 0;
  v_next integer;
  v_claimed boolean := false;
  v_prem boolean;
begin
  select * into u from public.users where id = p_user_id;
  if not found then raise exception 'user_not_found' using errcode = 'P0001'; end if;
  v_prem := u.premium_until > now();
  select * into d from public.daily_bonus where user_id = p_user_id;
  if found then
    v_claimed := d.last_day = v_today;
    v_streak := case when d.last_day >= v_today - 1 then d.streak else 0 end;
  end if;
  v_next := case when v_claimed then null else (v_streak % 7) + 1 end;
  return jsonb_build_object(
    'coins', u.coins,
    'premiumUntil', case when v_prem then u.premium_until end,
    'daily', jsonb_build_object(
      'streak', v_streak, 'claimedToday', v_claimed, 'nextDay', v_next,
      'multiplier', case when coalesce(v_prem, false) then 2 else 1 end,
      'rewards', (select jsonb_agg(public.econ_daily_reward(i) order by i) from generate_series(1, 7) i),
      'totalDays', coalesce(d.total_days, 0)),
    'referral', jsonb_build_object(
      'code', u.ref_code,
      'invited', (select count(*) from public.users r where r.referred_by = u.id),
      'rewarded', (select count(*) from public.users r where r.referred_by = u.id and r.referral_rewarded_at is not null),
      'earned', coalesce((select sum(delta) from public.coin_ledger where user_id = u.id and reason = 'referral'), 0),
      'friends', coalesce((select jsonb_agg(jsonb_build_object('firstName', r.first_name, 'photoUrl', r.photo_url,
                                    'rewarded', r.referral_rewarded_at is not null, 'joinedAt', r.created_at) order by r.created_at desc)
                           from (select * from public.users r where r.referred_by = u.id order by created_at desc limit 50) r), '[]'::jsonb)),
    'ledger', coalesce((select jsonb_agg(jsonb_build_object('delta', l.delta, 'reason', l.reason, 'at', l.created_at) order by l.id desc)
                        from (select * from public.coin_ledger where user_id = u.id order by id desc limit 20) l), '[]'::jsonb)
  );
end $$;

create or replace function public.claim_daily(p_user_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  d public.daily_bonus;
  v_today date := public.econ_today();
  v_day integer;
  v_reward integer;
begin
  perform 1 from public.users where id = p_user_id for update;
  select * into d from public.daily_bonus where user_id = p_user_id;
  if found and d.last_day = v_today then
    raise exception 'daily_claimed' using errcode = 'P0001';
  end if;
  v_day := case when found and d.last_day = v_today - 1 then (d.streak % 7) + 1 else 1 end;
  v_reward := public.econ_daily_reward(v_day) * case when public.is_premium_active(p_user_id) then 2 else 1 end;
  insert into public.daily_bonus as b (user_id, last_day, streak, total_days) values (p_user_id, v_today, v_day, 1)
  on conflict (user_id) do update set last_day = v_today, streak = v_day, total_days = b.total_days + 1;
  perform public.add_coins(p_user_id, v_reward, 'daily', v_today::text);
  return public.get_wallet(p_user_id) || jsonb_build_object('reward', v_reward);
end $$;

-- ---------------------------------------------------------------- referrals
-- Called by the Worker right after login when the app was opened with startapp=ref_<code>.
-- Only a brand-new account (no games yet, created in the last 24 h) can be referred, only once, never by itself.
create or replace function public.apply_referral(p_user_id uuid, p_code text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_inviter uuid;
begin
  select id into v_inviter from public.users where ref_code = lower(p_code) and not is_banned;
  if v_inviter is null or v_inviter = p_user_id then return false; end if;
  update public.users u set referred_by = v_inviter
  where u.id = p_user_id and u.referred_by is null and u.created_at > now() - interval '1 day'
    and not exists (select 1 from public.game_history_players where user_id = p_user_id)
    and (select referred_by from public.users where id = v_inviter) is distinct from p_user_id;
  return found;
end $$;

-- ---------------------------------------------------------------- game rewards
-- Fires for every player row the game server records (record_game_result). Pays CC for the game (capped
-- per day) and, on the invited friend's first finished game, the referral bonus to both players.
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
        perform public.add_coins(v_inviter, 300, 'referral', new.user_id::text);
      end if;
      perform public.add_coins(new.user_id, 150, 'referral_welcome', v_inviter::text);
    end if;
  end if;
  return new;
end $$;

drop trigger if exists game_player_rewards on public.game_history_players;
create trigger game_player_rewards after insert on public.game_history_players
  for each row execute function public.on_game_player_recorded();

-- ---------------------------------------------------------------- shop & premium
create or replace function public.get_shop(p_user_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'coins', u.coins,
    'premiumUntil', case when u.premium_until > now() then u.premium_until end,
    'plans', jsonb_build_array(
      jsonb_build_object('id', 'week', 'days', 7, 'price', 900),
      jsonb_build_object('id', 'month', 'days', 30, 'price', 3000)),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'kind', c.kind, 'title', c.title, 'price', c.price_cc, 'premium', c.premium,
        'minLevel', coalesce((c.unlock_rule->>'level')::integer, 1),
        'status', public.cosmetic_status(u.id, c.id, c.kind)) order by c.sort_order)
      from public.cosmetic_items c), '[]'::jsonb))
  from public.users u where u.id = p_user_id
$$;

create or replace function public.buy_item(p_user_id uuid, p_item text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_price integer;
begin
  select price_cc into v_price from public.cosmetic_items where id = p_item and not premium and price_cc is not null;
  if v_price is null then
    raise exception 'not_for_sale' using errcode = 'P0001';
  end if;
  begin
    insert into public.user_cosmetics (user_id, item_id) values (p_user_id, p_item);
  exception when unique_violation then
    raise exception 'already_owned' using errcode = 'P0001';
  end;
  perform public.add_coins(p_user_id, -v_price, 'shop', p_item);
  return public.get_shop(p_user_id);
end $$;

create or replace function public.buy_premium(p_user_id uuid, p_plan text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_price integer; v_days integer;
begin
  select x.price, x.days into v_price, v_days from (values ('week', 900, 7), ('month', 3000, 30)) as x(id, price, days)
  where x.id = p_plan;
  if v_price is null then
    raise exception 'unknown_plan' using errcode = 'P0001';
  end if;
  perform 1 from public.users where id = p_user_id for update;
  perform public.add_coins(p_user_id, -v_price, 'premium', p_plan || ':' || gen_random_uuid()::text);
  update public.users set premium_until = greatest(coalesce(premium_until, now()), now()) + make_interval(days => v_days)
  where id = p_user_id;
  return public.get_shop(p_user_id);
end $$;

-- ---------------------------------------------------------------- tiered achievements
-- Values come from server-recorded data only (online results, statistics, daily bonus, referrals).
create or replace function public.track_value(p_user_id uuid, p_metric text, p_game public.game_type) returns integer
language sql stable security definer set search_path = public, pg_temp as $$
  select case p_metric
    when 'wins' then (select count(*)::integer from public.game_history_players gp join public.game_history h on h.id = gp.game_id
                      where gp.user_id = p_user_id and gp.result = 'win' and (p_game is null or h.game_type = p_game))
    when 'played' then (select count(*)::integer from public.game_history_players gp join public.game_history h on h.id = gp.game_id
                        where gp.user_id = p_user_id and (p_game is null or h.game_type = p_game))
    when 'streak' then (select coalesce(max(best_streak), 0) from public.user_statistics where user_id = p_user_id)
    when 'level' then (select level::integer from public.users where id = p_user_id)
    when 'rating' then (select coalesce(max(rating), 1000) from public.user_statistics where user_id = p_user_id and played > 0)
    when 'referrals' then (select count(*)::integer from public.users where referred_by = p_user_id and referral_rewarded_at is not null)
    when 'daily' then (select coalesce(total_days, 0) from public.daily_bonus where user_id = p_user_id)
    else 0 end
$$;

create or replace function public.get_achievements(p_user_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'title', t.title, 'description', t.description, 'icon', t.icon, 'gameType', t.game_type,
      'thresholds', to_jsonb(t.thresholds), 'value', v.value,
      'reached', (select count(*) from unnest(t.thresholds) th where th <= v.value),
      'claimed', coalesce(c.tier, 0)) order by t.sort_order), '[]'::jsonb)
  from public.achievement_tracks t
  cross join lateral (select coalesce(public.track_value(p_user_id, t.metric, t.game_type), 0) as value) v
  left join public.user_track_claims c on c.user_id = p_user_id and c.track_id = t.id
$$;

create or replace function public.claim_achievement(p_user_id uuid, p_track text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  t public.achievement_tracks;
  v_value integer;
  v_reached integer;
  v_claimed integer;
  v_total integer := 0;
  i integer;
begin
  select * into t from public.achievement_tracks where id = p_track;
  if not found then raise exception 'nothing_to_claim' using errcode = 'P0001'; end if;
  perform 1 from public.users where id = p_user_id for update;
  v_value := coalesce(public.track_value(p_user_id, t.metric, t.game_type), 0);
  select count(*) into v_reached from unnest(t.thresholds) th where th <= v_value;
  select coalesce((select tier from public.user_track_claims where user_id = p_user_id and track_id = p_track), 0) into v_claimed;
  if v_reached <= v_claimed then
    raise exception 'nothing_to_claim' using errcode = 'P0001';
  end if;
  for i in v_claimed + 1 .. v_reached loop
    perform public.add_coins(p_user_id, public.econ_tier_reward(i), 'achievement', p_track || ':' || i);
    v_total := v_total + public.econ_tier_reward(i);
  end loop;
  insert into public.user_track_claims as c (user_id, track_id, tier) values (p_user_id, p_track, v_reached)
  on conflict (user_id, track_id) do update set tier = excluded.tier, updated_at = now();
  return jsonb_build_object('reward', v_total, 'tracks', public.get_achievements(p_user_id),
                            'coins', (select coins from public.users where id = p_user_id));
end $$;

-- ---------------------------------------------------------------- lock down
do $$
declare f text;
begin
  foreach f in array array[
    'public.is_premium_active(uuid)',
    'public.add_coins(uuid, integer, text, text)',
    'public.cosmetic_status(uuid, text, public.cosmetic_kind)',
    'public.check_cosmetic(uuid, text, public.cosmetic_kind)',
    'public.effective_cosmetic(uuid, text, public.cosmetic_kind)',
    'public.get_me(uuid)',
    'public.update_user_settings(uuid, jsonb)',
    'public.get_player_card(uuid, public.game_type)',
    'public.get_wallet(uuid)',
    'public.claim_daily(uuid)',
    'public.apply_referral(uuid, text)',
    'public.on_game_player_recorded()',
    'public.get_shop(uuid)',
    'public.buy_item(uuid, text)',
    'public.buy_premium(uuid, text)',
    'public.track_value(uuid, text, public.game_type)',
    'public.get_achievements(uuid)',
    'public.claim_achievement(uuid, text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', f);
    end if;
  end loop;
end $$;

commit;

notify pgrst, 'reload schema';
