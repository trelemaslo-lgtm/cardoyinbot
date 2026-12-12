-- CARD ARENA — server-side functions.
-- These are SECURITY DEFINER and callable ONLY by service_role (the Cloudflare Worker).

begin;

-- Same curve as packages/shared-types/src/progression.ts
create or replace function public.level_for_xp(p_xp integer) returns smallint
language sql immutable as $$
  select least(100, greatest(1, floor((1 + sqrt(1 + (4.0 * greatest(p_xp, 0)) / 50)) / 2)))::smallint
$$;

create or replace function public.users_sync_level() returns trigger
language plpgsql as $$
begin
  new.level := public.level_for_xp(new.xp);
  return new;
end $$;
create trigger users_sync_level before insert or update of xp on public.users
  for each row execute function public.users_sync_level();

-- Called after a verified Telegram login. Creates or refreshes the user and makes
-- sure the settings + per-game statistics rows exist. Returns the full "me" payload.
create or replace function public.upsert_telegram_user(
  p_telegram_id   bigint,
  p_first_name    text,
  p_last_name     text,
  p_username      text,
  p_photo_url     text,
  p_language_code text,
  p_is_premium    boolean
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user public.users;
begin
  insert into public.users as u (telegram_id, first_name, last_name, username, photo_url, language_code, is_premium, last_seen_at)
  values (p_telegram_id, left(coalesce(nullif(p_first_name, ''), 'Player'), 128), left(p_last_name, 128),
          nullif(p_username, ''), p_photo_url, left(p_language_code, 16), coalesce(p_is_premium, false), now())
  on conflict (telegram_id) do update set
    first_name    = excluded.first_name,
    last_name     = excluded.last_name,
    username      = excluded.username,
    photo_url     = coalesce(excluded.photo_url, u.photo_url),
    language_code = excluded.language_code,
    is_premium    = excluded.is_premium,
    last_seen_at  = now()
  returning * into v_user;

  insert into public.user_settings (user_id, language)
  values (v_user.id, case when p_language_code in ('ru', 'en', 'uk') then p_language_code else 'ru' end)
  on conflict (user_id) do nothing;

  insert into public.user_statistics (user_id, game_type)
  select v_user.id, g from unnest(enum_range(null::public.game_type)) as g
  on conflict do nothing;

  return public.get_me(v_user.id);
end $$;

create or replace function public.get_me(p_user_id uuid) returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'user', jsonb_build_object(
      'id', u.id, 'telegramId', u.telegram_id, 'username', u.username,
      'firstName', u.first_name, 'lastName', u.last_name, 'photoUrl', u.photo_url,
      'xp', u.xp, 'level', u.level, 'createdAt', u.created_at,
      'isBanned', u.is_banned),
    'settings', jsonb_build_object(
      'theme', s.theme, 'language', s.language, 'sound', s.sound, 'haptics', s.haptics,
      'notifications', s.notifications, 'cardSkin', s.card_skin, 'fourColorSuits', s.four_color_suits),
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

-- Partial settings update from an already-validated JSON patch (API validates keys/types too).
create or replace function public.update_user_settings(p_user_id uuid, p_patch jsonb) returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_skin text := p_patch->>'cardSkin';
  v_required integer;
begin
  -- Cosmetics are earned, never trusted from the client: enforce unlock level server-side.
  if v_skin is not null then
    select coalesce((unlock_rule->>'level')::integer, 1) into v_required
      from public.cosmetic_items where id = v_skin and kind = 'card_back';
    if v_required is null then
      raise exception 'unknown_skin' using errcode = 'P0001';
    end if;
    if v_required > (select level from public.users where id = p_user_id) then
      raise exception 'skin_locked' using errcode = 'P0001';
    end if;
  end if;

  update public.user_settings set
    theme            = coalesce(p_patch->>'theme', theme),
    language         = coalesce(p_patch->>'language', language),
    sound            = coalesce((p_patch->>'sound')::boolean, sound),
    haptics          = coalesce((p_patch->>'haptics')::boolean, haptics),
    notifications    = coalesce((p_patch->>'notifications')::boolean, notifications),
    card_skin        = coalesce(p_patch->>'cardSkin', card_skin),
    four_color_suits = coalesce((p_patch->>'fourColorSuits')::boolean, four_color_suits)
  where user_id = p_user_id;
  if not found then
    raise exception 'settings not found' using errcode = 'P0002';
  end if;
  return public.get_me(p_user_id);
end $$;

-- Leaderboard: all-time (live from user_statistics) or current ISO week (leaderboard table).
create or replace function public.get_leaderboard(
  p_game_type public.game_type, p_period text, p_user_id uuid, p_limit integer default 50
) returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  v_week date := date_trunc('week', now() at time zone 'utc')::date;
  v_entries jsonb;
  v_me jsonb;
begin
  p_limit := least(greatest(p_limit, 1), 100);
  if p_period = 'weekly' then
    with ranked as (
      select l.user_id, l.points as rating, l.wins, l.played,
             rank() over (order by l.points desc, l.wins desc) as rnk
      from public.leaderboard l
      join public.users u on u.id = l.user_id and not u.is_banned
      where l.week_start = v_week and l.game_type = p_game_type and l.played > 0
    )
    select coalesce(jsonb_agg(e order by (e->>'rank')::int) filter (where (e->>'rank')::int <= p_limit), '[]'),
           (array_agg(e) filter (where e->>'userId' = p_user_id::text))[1]
      into v_entries, v_me
    from (
      select jsonb_build_object('rank', r.rnk, 'userId', u.id, 'firstName', u.first_name, 'username', u.username,
             'photoUrl', u.photo_url, 'level', u.level, 'rating', r.rating, 'wins', r.wins, 'played', r.played) as e
      from ranked r join public.users u on u.id = r.user_id
    ) x;
  else
    with ranked as (
      select s.user_id, s.rating, s.wins, s.played,
             rank() over (order by s.rating desc, s.wins desc) as rnk
      from public.user_statistics s
      join public.users u on u.id = s.user_id and not u.is_banned
      where s.game_type = p_game_type and s.played > 0
    )
    select coalesce(jsonb_agg(e order by (e->>'rank')::int) filter (where (e->>'rank')::int <= p_limit), '[]'),
           (array_agg(e) filter (where e->>'userId' = p_user_id::text))[1]
      into v_entries, v_me
    from (
      select jsonb_build_object('rank', r.rnk, 'userId', u.id, 'firstName', u.first_name, 'username', u.username,
             'photoUrl', u.photo_url, 'level', u.level, 'rating', r.rating, 'wins', r.wins, 'played', r.played) as e
      from ranked r join public.users u on u.id = r.user_id
    ) x;
  end if;

  return jsonb_build_object('gameType', p_game_type, 'period', p_period,
                            'entries', coalesce(v_entries, '[]'::jsonb), 'me', v_me);
end $$;

-- Lock function execution down to the backend.
revoke all on function public.upsert_telegram_user(bigint, text, text, text, text, text, boolean) from public;
revoke all on function public.get_me(uuid) from public;
revoke all on function public.update_user_settings(uuid, jsonb) from public;
revoke all on function public.get_leaderboard(public.game_type, text, uuid, integer) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.upsert_telegram_user(bigint, text, text, text, text, text, boolean) to service_role;
    grant execute on function public.get_me(uuid) to service_role;
    grant execute on function public.update_user_settings(uuid, jsonb) to service_role;
    grant execute on function public.get_leaderboard(public.game_type, text, uuid, integer) to service_role;
  end if;
end $$;

commit;
