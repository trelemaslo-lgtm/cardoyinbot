#!/usr/bin/env bash
# Applies all migrations + policies to a throwaway local Postgres and runs SQL assertions.
# Usage: DATABASE_URL=postgres://... bash scripts/test-migrations.sh
# Without DATABASE_URL it uses the local `postgres` superuser via `sudo -u postgres` / peer auth.
set -euo pipefail
cd "$(dirname "$0")/.."

DB=card_arena_migration_test
if [[ -n "${DATABASE_URL:-}" ]]; then
  PSQL=(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q)
  ADMIN=("${PSQL[@]}")
else
  run_pg() { if [[ $(id -un) == postgres ]]; then "$@"; else su postgres -c "$(printf '%q ' "$@")"; fi; }
  run_pg psql -q -c "drop database if exists $DB" -c "create database $DB"
  PSQL=(run_pg psql -d "$DB" -v ON_ERROR_STOP=1 -q)
fi

echo "→ Supabase role shim"
"${PSQL[@]}" <<'SQL'
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated, service_role;
SQL

for f in database/migrations/*.sql database/policies/*.sql; do
  echo "→ $f"
  "${PSQL[@]}" -f "$f"
done

echo "→ assertions"
"${PSQL[@]}" <<'SQL'
\set ON_ERROR_STOP 1
-- level curve matches shared-types
do $$ begin
  assert public.level_for_xp(0) = 1;
  assert public.level_for_xp(99) = 1;
  assert public.level_for_xp(100) = 2;
  assert public.level_for_xp(300) = 3;
  assert public.level_for_xp(999) = 4;
  assert public.level_for_xp(1000) = 5;
  assert public.level_for_xp(100000000) = 100;
end $$;

-- upsert creates user + settings + 4 stats rows; second call updates, does not duplicate
do $$
declare me jsonb; me2 jsonb;
begin
  me := public.upsert_telegram_user(111, 'Ivan', null, 'ivan', 'https://t.me/i/userpic/1.jpg', 'ru', false);
  assert me->'user'->>'firstName' = 'Ivan', 'first name';
  assert jsonb_array_length(me->'stats') = 4, 'stats rows';
  assert me->'settings'->>'theme' = 'system', 'default theme';
  me2 := public.upsert_telegram_user(111, 'Ivan2', 'P', 'ivan', null, 'en', true);
  assert me2->'user'->>'id' = me->'user'->>'id', 'same id';
  assert me2->'user'->>'firstName' = 'Ivan2', 'updated name';
  assert me2->'user'->>'photoUrl' = 'https://t.me/i/userpic/1.jpg', 'photo kept when null';
  assert (select count(*) from public.users) = 1;
  perform public.upsert_telegram_user(222, 'Olga', null, null, null, 'xx', false);
  assert (select language from public.user_settings s join public.users u on u.id = s.user_id where telegram_id = 222) = 'ru', 'unknown lang -> ru';
end $$;

-- settings patch
do $$
declare uid uuid := (select id from public.users where telegram_id = 111); me jsonb;
begin
  me := public.update_user_settings(uid, '{"theme":"dark","haptics":false}');
  assert me->'settings'->>'theme' = 'dark';
  assert (me->'settings'->>'haptics')::boolean = false;
  assert (me->'settings'->>'sound')::boolean = true, 'untouched';
end $$;

-- locked skin is refused at level 1, allowed once level 5 is reached
do $$
declare uid uuid := (select id from public.users where telegram_id = 111);
begin
  begin perform public.update_user_settings(uid, '{"cardSkin":"royal-gold"}'); raise exception 'expected skin_locked';
  exception when raise_exception then assert sqlerrm = 'skin_locked', sqlerrm; end;
  begin perform public.update_user_settings(uid, '{"cardSkin":"nope"}'); raise exception 'expected unknown_skin';
  exception when raise_exception then assert sqlerrm = 'unknown_skin', sqlerrm; end;
  assert public.get_me(uid)->'settings'->>'tableSkin' = 'green';
  begin perform public.update_user_settings(uid, '{"tableSkin":"burgundy"}'); raise exception 'expected skin_locked';
  exception when raise_exception then assert sqlerrm = 'skin_locked', sqlerrm; end;
  begin perform public.update_user_settings(uid, '{"tableSkin":"royal-gold"}'); raise exception 'expected unknown_skin (card back is not a table)';
  exception when raise_exception then assert sqlerrm = 'unknown_skin', sqlerrm; end;
  update public.users set xp = 1000 where id = uid;
  assert public.update_user_settings(uid, '{"cardSkin":"royal-gold"}')->'settings'->>'cardSkin' = 'royal-gold';
  assert public.update_user_settings(uid, '{"tableSkin":"burgundy"}')->'settings'->>'tableSkin' = 'burgundy';
  assert not has_function_privilege('anon', 'public.check_cosmetic(uuid, text, public.cosmetic_kind)', 'execute');
  update public.users set xp = 0 where id = uid;
end $$;

-- xp updates level via trigger
update public.users set xp = 650 where telegram_id = 111;
do $$ begin assert (select level from public.users where telegram_id = 111) = 4; end $$;

-- constraints
do $$ begin
  begin insert into public.users (telegram_id, first_name, photo_url) values (333, 'x', 'http://insecure');
    raise exception 'expected check violation'; exception when check_violation then null; end;
  begin insert into public.friends (requester_id, addressee_id)
    select id, id from public.users where telegram_id = 111;
    raise exception 'expected self-friend violation'; exception when check_violation then null; end;
  begin insert into public.game_rooms (code, game_type, max_players) values ('abc', 'durak', 4);
    raise exception 'expected code violation'; exception when check_violation then null; end;
end $$;

-- leaderboard: only players with games
update public.user_statistics set played = 3, wins = 2, losses = 1, rating = 1040
  where game_type = 'durak' and user_id = (select id from public.users where telegram_id = 222);
do $$
declare lb jsonb; uid uuid := (select id from public.users where telegram_id = 222);
begin
  lb := public.get_leaderboard('durak', 'all', uid, 50);
  assert jsonb_array_length(lb->'entries') = 1, 'one ranked player';
  assert (lb->'me'->>'rank')::int = 1, 'me rank';
  lb := public.get_leaderboard('durak', 'weekly', uid, 50);
  assert jsonb_array_length(lb->'entries') = 0, 'weekly empty';
  assert lb->'me' = 'null'::jsonb or lb->'me' is null;
end $$;

-- rooms
do $$
declare uid uuid := (select id from public.users where telegram_id = 111); r uuid;
begin
  r := public.create_room(uid, 'ROOM01', 'durak', 'podkidnoy', 'private', 2::smallint, '{}');
  assert r is not null;
  begin perform public.create_room(uid, 'ROOM01', 'durak', 'podkidnoy', 'private', 2::smallint, '{}');
    raise exception 'expected code_taken'; exception when raise_exception then assert sqlerrm = 'code_taken', sqlerrm; end;
  perform public.set_room_status(r, 'playing');
  assert (select started_at from public.game_rooms where id = r) is not null;
end $$;

-- results: rating, xp, stats, weekly board, achievements, missions, idempotency
do $$
declare a uuid := (select id from public.users where telegram_id = 111);
        b uuid := (select id from public.users where telegram_id = 222);
        r uuid := (select id from public.game_rooms where code = 'ROOM01');
        res jsonb; xa integer := (select xp from public.users where telegram_id = 111);
        ra integer := (select rating from public.user_statistics where user_id = (select id from public.users where telegram_id = 111) and game_type = 'durak');
        rb integer := (select rating from public.user_statistics where user_id = (select id from public.users where telegram_id = 222) and game_type = 'durak');
        payload jsonb;
begin
  payload := jsonb_build_object('matchKey', 'ROOM01:1', 'gameType', 'durak', 'variant', 'podkidnoy', 'rated', true,
    'withFriend', true, 'playerCount', 2, 'startedAt', now() - interval '5 minutes', 'finishedAt', now(),
    'players', jsonb_build_array(
      jsonb_build_object('userId', a, 'seat', 0, 'result', 'win', 'place', 1),
      jsonb_build_object('userId', b, 'seat', 1, 'result', 'loss', 'place', 2)));
  res := public.record_game_result(r, payload);
  assert jsonb_array_length(res->'players') = 2, res::text;
  assert (select rating from public.user_statistics where user_id = a and game_type = 'durak') > ra, 'winner gains';
  assert (select rating from public.user_statistics where user_id = b and game_type = 'durak') < rb, 'loser drops';
  assert (select wins from public.user_statistics where user_id = a and game_type = 'durak') = 1;
  assert (select xp from public.users where id = a) >= xa + 60 + 50 + 100, 'win xp + first_game + first_win';
  assert (select count(*) from public.user_achievements where user_id = a and unlocked_at is not null) = 2;
  assert (select points from public.leaderboard where user_id = a and game_type = 'durak') = 3;
  assert (select progress from public.user_daily_missions where user_id = a and mission_id = 'play_3') = 1;
  assert (select progress from public.user_daily_missions where user_id = a and mission_id = 'with_friend') = 1;
  assert (select completed_at from public.user_daily_missions where user_id = a and mission_id = 'win_1') is not null;
  assert not exists (select 1 from public.user_daily_missions where user_id = b and mission_id = 'win_1');
  assert (select status from public.game_rooms where id = r) = 'finished';
  -- same match again: no double counting
  res := public.record_game_result(r, payload);
  assert (res->>'duplicate')::boolean, 'duplicate detected';
  assert (select wins from public.user_statistics where user_id = a and game_type = 'durak') = 1;
  -- claim the completed mission once
  perform public.claim_mission(a, 'win_1');
  begin perform public.claim_mission(a, 'win_1'); raise exception 'expected not claimable';
  exception when raise_exception then assert sqlerrm = 'mission_not_claimable', sqlerrm; end;
  assert jsonb_array_length(public.get_history(a, 10)) = 1;
  assert jsonb_array_length(public.get_progress(a)->'missions') = 4;
  -- unrated game: history and XP, no rating
  res := public.record_game_result(null, payload || jsonb_build_object('matchKey', 'BOTS:1', 'rated', false));
  assert (select played from public.user_statistics where user_id = a and game_type = 'durak') = 1, 'unrated not counted';
  assert jsonb_array_length(public.get_history(a, 10)) = 2;
end $$;

-- friends
do $$
declare a uuid := (select id from public.users where telegram_id = 111);
        b uuid := (select id from public.users where telegram_id = 222); f jsonb;
begin
  f := public.friend_request(b, '@ivan', null);
  assert jsonb_array_length(f->'outgoing') = 1;
  assert jsonb_array_length(public.get_friends(a)->'incoming') = 1;
  assert public.friend_telegram_id(b, a) is null, 'not yet friends';
  f := public.friend_request(a, null, b);
  assert jsonb_array_length(f->'friends') = 1, 'mutual request accepts';
  assert public.friend_telegram_id(b, a) = 111;
  begin perform public.friend_request(a, 'nobody_here', null); raise exception 'expected user_not_found';
  exception when raise_exception then assert sqlerrm = 'user_not_found', sqlerrm; end;
  begin perform public.friend_request(a, null, a); raise exception 'expected self';
  exception when raise_exception then assert sqlerrm = 'cannot_add_self', sqlerrm; end;
  f := public.friend_remove(a, b);
  assert jsonb_array_length(f->'friends') = 0;
end $$;

-- RLS as authenticated user 111
select set_config('request.jwt.claims', json_build_object('sub', (select id from public.users where telegram_id = 111), 'role', 'authenticated')::text, false);
set role authenticated;
do $$ begin
  assert (select count(*) from public.user_settings) = 1, 'sees only own settings';
  assert (select count(*) from public.users) = 2, 'sees public profiles';
  assert (select count(*) from public.game_history_players) = 4, 'own games visible, no recursion';
  begin update public.users set xp = 999999; raise exception 'expected denied';
  exception when insufficient_privilege then null; end;
  begin perform public.upsert_telegram_user(1, 'x', null, null, null, null, false); raise exception 'expected denied';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set role anon;
do $$ begin
  begin perform count(*) from public.users; raise exception 'expected denied';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set role service_role;
do $$ begin assert (select count(*) from public.user_settings) = 2, 'service role bypasses RLS'; end $$;
reset role;
\echo ALL DATABASE ASSERTIONS PASSED
SQL

# migrations must be re-runnable for the seed file
"${PSQL[@]}" -f database/migrations/0003_seed_catalog.sql
echo "→ seed is idempotent"
