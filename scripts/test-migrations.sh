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

-- economy: wallet, daily bonus, referrals, game CC, shop, premium, achievements
do $$
declare a uuid := (select id from public.users where telegram_id = 111);
        b uuid := (select id from public.users where telegram_id = 222);
        n uuid; w jsonb; c0 bigint; c1 bigint; s jsonb; payload jsonb; ach jsonb;
begin
  -- the earlier games already paid CC through the trigger (rated win 20, rated loss 5, unrated win 6)
  assert (select coins from public.users where id = a) = 26, 'a game coins: ' || (select coins from public.users where id = a);
  assert (select coins from public.users where id = b) = 7, 'b game coins (rated loss 5 + unrated loss 2)';
  assert (select count(*) from public.coin_ledger where user_id = a and reason = 'game') = 2;

  -- daily bonus: once per day, streak continues from yesterday, breaks after a gap
  w := public.claim_daily(a);
  assert (w->>'reward')::int = 50 and (w->'daily'->>'claimedToday')::boolean and (w->'daily'->>'streak')::int = 1, w::text;
  begin perform public.claim_daily(a); raise exception 'expected daily_claimed';
  exception when raise_exception then assert sqlerrm = 'daily_claimed', sqlerrm; end;
  update public.daily_bonus set last_day = public.econ_today() - 1, streak = 7 where user_id = a;
  w := public.claim_daily(a);
  assert (w->>'reward')::int = 50 and (w->'daily'->>'streak')::int = 1, 'after day 7 the week starts again';
  update public.daily_bonus set last_day = public.econ_today() - 1, streak = 2 where user_id = a;
  assert (public.claim_daily(a)->>'reward')::int = 70, 'day 3';
  update public.daily_bonus set last_day = public.econ_today() - 3, streak = 5 where user_id = a;
  assert (public.get_wallet(a)->'daily'->>'streak')::int = 0, 'gap breaks the streak';
  assert (public.claim_daily(a)->>'reward')::int = 50, 'restart at day 1';
  assert (select total_days from public.daily_bonus where user_id = a) = 4;

  -- add_coins: never below zero, idempotent by ref
  c0 := (select coins from public.users where id = a);
  begin perform public.add_coins(a, -1000000, 'shop', 'x'); raise exception 'expected not_enough_coins';
  exception when raise_exception then assert sqlerrm = 'not_enough_coins', sqlerrm; end;
  perform public.add_coins(a, 10, 'admin', 'once');
  assert public.add_coins(a, 10, 'admin', 'once') is null, 'second call ignored';
  assert (select coins from public.users where id = a) = c0 + 10;

  -- referrals: only a fresh account, never self, never twice; reward after the first finished game
  assert not public.apply_referral(a, (select ref_code from public.users where id = a)), 'self';
  assert not public.apply_referral(a, (select ref_code from public.users where id = b)), 'a already played';
  perform public.upsert_telegram_user(444, 'Newbie', null, null, null, 'uz', false);
  n := (select id from public.users where telegram_id = 444);
  assert not public.apply_referral(n, 'nope'), 'unknown code';
  assert public.apply_referral(n, upper((select ref_code from public.users where id = a))), 'fresh account';
  assert not public.apply_referral(n, (select ref_code from public.users where id = b)), 'only once';
  assert (select referred_by from public.users where id = n) = a;
  assert (public.get_wallet(a)->'referral'->>'invited')::int = 1;
  c0 := (select coins from public.users where id = a);
  payload := jsonb_build_object('matchKey', 'REF:1', 'gameType', 'durak', 'variant', 'podkidnoy', 'rated', true,
    'playerCount', 2, 'startedAt', now() - interval '3 minutes', 'finishedAt', now(),
    'players', jsonb_build_array(jsonb_build_object('userId', n, 'seat', 0, 'result', 'loss', 'place', 2)));
  perform public.record_game_result(null, payload);
  assert (select coins from public.users where id = a) = c0 + 100, 'inviter bonus';
  assert (select coins from public.users where id = n) = 5 + 50, 'game + welcome bonus';
  perform public.record_game_result(null, payload || jsonb_build_object('matchKey', 'REF:2'));
  assert (select coins from public.users where id = a) = c0 + 100, 'referral paid once';
  assert (public.get_wallet(a)->'referral'->>'rewarded')::int = 1;

  -- daily cap on game CC
  update public.users set premium_until = null where id = n;
  insert into public.coin_ledger (user_id, delta, reason, ref, balance_after) values (n, 285, 'game', 'fake', 450);
  update public.users set coins = coins + 285 where id = n;  -- 10 + 285 = 295 earned today
  c0 := (select coins from public.users where id = n);
  perform public.record_game_result(null, payload || jsonb_build_object('matchKey', 'REF:3', 'players',
    jsonb_build_array(jsonb_build_object('userId', n, 'seat', 0, 'result', 'win', 'place', 1))));
  assert (select coins from public.users where id = n) = c0 + 5, 'capped at 300 per day';

  -- shop: price, ownership, no double purchase; locked items cannot be used
  update public.users set coins = 1000 where id = b;
  begin perform public.update_user_settings(b, '{"cardSkin":"dragon"}'); raise exception 'expected not_owned';
  exception when raise_exception then assert sqlerrm = 'not_owned', sqlerrm; end;
  s := public.buy_item(b, 'dragon');
  assert (s->>'coins')::int = 400, s->>'coins';
  assert public.update_user_settings(b, '{"cardSkin":"dragon"}')->'settings'->>'cardSkin' = 'dragon';
  begin perform public.buy_item(b, 'dragon'); raise exception 'expected already_owned';
  exception when raise_exception then assert sqlerrm = 'already_owned', sqlerrm; end;
  begin perform public.buy_item(b, 'pharaoh'); raise exception 'expected not_enough_coins';
  exception when raise_exception then assert sqlerrm = 'not_enough_coins', sqlerrm; end;
  assert not exists (select 1 from public.user_cosmetics where user_id = b and item_id = 'pharaoh'), 'rolled back';
  begin perform public.buy_item(b, 'aurora'); raise exception 'expected not_for_sale';
  exception when raise_exception then assert sqlerrm = 'not_for_sale', sqlerrm; end;
  begin perform public.buy_item(b, 'classic'); raise exception 'expected not_for_sale';
  exception when raise_exception then assert sqlerrm = 'not_for_sale', sqlerrm; end;

  -- premium: bought with CC, unlocks premium items while active, frame visible to others only while active
  begin perform public.update_user_settings(b, '{"avatarFrame":"frame-gold"}'); raise exception 'expected premium_required';
  exception when raise_exception then assert sqlerrm = 'premium_required', sqlerrm; end;
  begin perform public.buy_premium(b, 'month'); raise exception 'expected not_enough_coins';
  exception when raise_exception then assert sqlerrm = 'not_enough_coins', sqlerrm; end;
  begin perform public.buy_premium(b, 'year'); raise exception 'expected unknown_plan';
  exception when raise_exception then assert sqlerrm = 'unknown_plan', sqlerrm; end;
  update public.users set coins = 2000 where id = b;
  s := public.buy_premium(b, 'week');
  assert (s->>'coins')::int = 1100 and s->>'premiumUntil' is not null;
  s := public.buy_premium(b, 'week');
  assert (select premium_until from public.users where id = b) > now() + interval '13 days', 'extends';
  w := public.update_user_settings(b, '{"avatarFrame":"frame-gold","title":"title-king","tableSkin":"cosmos"}');
  assert w->'settings'->>'avatarFrame' = 'frame-gold';
  assert w->'user'->>'premiumUntil' is not null;
  assert public.get_player_card(b, 'durak')->>'frame' = 'frame-gold';
  assert (public.get_player_card(b, 'durak')->>'premium')::boolean;
  assert (public.claim_daily(b)->>'reward')::int = 100, 'premium doubles the daily bonus';
  update public.users set premium_until = now() - interval '1 minute' where id = b;
  assert public.get_player_card(b, 'durak')->>'frame' = 'none', 'expired premium hides the frame';
  assert public.get_player_card(b, 'durak')->>'title' = 'none';
  assert public.get_me(b)->'user'->'premiumUntil' = 'null'::jsonb;
  assert public.update_user_settings(b, '{"avatarFrame":"none"}')->'settings'->>'avatarFrame' = 'none';
  begin perform public.update_user_settings(b, '{"title":"title-master"}'); raise exception 'expected skin_locked';
  exception when raise_exception then assert sqlerrm = 'skin_locked', sqlerrm; end;

  -- achievements: tiers from server data, claimed once, rewards per tier
  ach := public.get_achievements(a);
  assert jsonb_array_length(ach) = 11;
  assert (select (x->>'reached')::int from jsonb_array_elements(ach) x where x->>'id' = 'wins_total') = 1;
  assert (select (x->>'reached')::int from jsonb_array_elements(ach) x where x->>'id' = 'daily') = 1, 'daily 4 days -> bronze';
  c0 := (select coins from public.users where id = a);
  w := public.claim_achievement(a, 'wins_total');
  assert (w->>'reward')::int = 50;
  assert (select coins from public.users where id = a) = c0 + 50;
  begin perform public.claim_achievement(a, 'wins_total'); raise exception 'expected nothing_to_claim';
  exception when raise_exception then assert sqlerrm = 'nothing_to_claim', sqlerrm; end;
  update public.users set xp = 30000 where id = a;   -- level 25 -> tiers 1..4 of 'level'
  c1 := (select coins from public.users where id = a);
  assert (public.claim_achievement(a, 'level')->>'reward')::int = 50 + 100 + 200 + 400;
  assert (select coins from public.users where id = a) = c1 + 750;
  assert public.update_user_settings(a, '{"title":"title-veteran"}')->'settings'->>'title' = 'title-veteran';
  update public.users set xp = 650 where id = a;
  assert (select sum(delta) from public.coin_ledger where user_id = a) = (select coins from public.users where id = a), 'ledger matches balance';

  -- Telegram Stars purchases: right pack and buyer only, one credit per charge, refunds take coins back
  c0 := (select coins from public.users where id = b);
  w := public.credit_star_purchase(b, 222, 'cc1100', 100, 'charge-1');
  assert (w->>'credited')::int = 1100 and (select coins from public.users where id = b) = c0 + 1100, w::text;
  assert (public.credit_star_purchase(b, 222, 'cc1100', 100, 'charge-1')->>'duplicate')::boolean, 'same charge twice';
  assert (select coins from public.users where id = b) = c0 + 1100;
  begin perform public.credit_star_purchase(b, 222, 'cc1100', 1, 'charge-2'); raise exception 'expected bad_pack';
  exception when raise_exception then assert sqlerrm = 'bad_pack', sqlerrm; end;
  begin perform public.credit_star_purchase(b, 222, 'cc999', 100, 'charge-3'); raise exception 'expected bad_pack';
  exception when raise_exception then assert sqlerrm = 'bad_pack', sqlerrm; end;
  begin perform public.credit_star_purchase(b, 111, 'cc500', 50, 'charge-4'); raise exception 'expected buyer_mismatch';
  exception when raise_exception then assert sqlerrm = 'buyer_mismatch', sqlerrm; end;
  assert not exists (select 1 from public.star_payments where charge_id in ('charge-2', 'charge-3', 'charge-4'));
  update public.users set coins = 300 where id = b;
  w := public.refund_star_purchase('charge-1');
  assert (w->>'taken')::int = 300 and (select coins from public.users where id = b) = 0, 'refund takes what is left';
  assert not (public.refund_star_purchase('charge-1')->>'refunded')::boolean, 'refund once';
  assert not has_function_privilege('authenticated', 'public.credit_star_purchase(uuid, bigint, text, integer, text, text)', 'execute');

  assert not has_function_privilege('anon', 'public.add_coins(uuid, integer, text, text)', 'execute');
  assert not has_function_privilege('authenticated', 'public.buy_premium(uuid, text)', 'execute');
  assert has_function_privilege('service_role', 'public.claim_daily(uuid)', 'execute');
end $$;

-- seasons, card faces, win effects, holiday promo, referrals by daily activity / typed code, premium stats
do $$
declare a uuid := (select id from public.users where telegram_id = 111);
        b uuid := (select id from public.users where telegram_id = 222);
        m uuid; k uuid; w jsonb; c0 bigint; ca bigint; on_s text; off_s text; prem timestamptz;
begin
  -- exactly one of the two seasons can run at a time; items outside their season are not sold
  assert not (public.season_active('newyear') and public.season_active('navruz'));
  assert public.season_active(null), 'regular items are always in season';
  off_s := case when public.season_active('newyear') then 'navruz' else 'newyear' end;
  on_s := case when public.season_active('newyear') then 'newyear' when public.season_active('navruz') then 'navruz' end;
  assert public.season_ends(off_s) is null;
  update public.users set coins = coins + 5000 where id = a;
  begin perform public.buy_item(a, 'face-' || off_s); raise exception 'expected season_over';
  exception when raise_exception then assert sqlerrm = 'season_over', sqlerrm; end;
  assert (select (x->>'seasonActive')::boolean from jsonb_array_elements(public.get_shop(a)->'items') x where x->>'id' = 'face-' || off_s) = false;
  -- an owned seasonal item stays usable after its season
  insert into public.user_cosmetics (user_id, item_id) values (a, 'win-' || case off_s when 'newyear' then 'snow' else 'tulips' end);
  assert public.update_user_settings(a, jsonb_build_object('winEffect', 'win-' || case off_s when 'newyear' then 'snow' else 'tulips' end))
    ->'settings'->>'winEffect' like 'win-%';
  if on_s is not null then
    c0 := (select coins from public.users where id = a);
    perform public.buy_item(a, 'face-' || on_s);
    assert (select coins from public.users where id = a) = c0 - 1500;
    assert public.season_ends(on_s) > now();
  end if;

  -- faces and win effects: defaults are free, others owned or Premium
  assert public.get_me(a)->'settings'->>'cardFace' = 'face-classic';
  assert public.update_user_settings(a, '{"winEffect":"win-confetti"}')->'settings'->>'winEffect' = 'win-confetti';
  begin perform public.update_user_settings(a, '{"winEffect":"win-gold"}'); raise exception 'expected not_owned';
  exception when raise_exception then assert sqlerrm = 'not_owned', sqlerrm; end;
  begin perform public.update_user_settings(b, '{"cardFace":"face-royal"}'); raise exception 'expected premium_required';
  exception when raise_exception then assert sqlerrm = 'premium_required', sqlerrm; end;
  begin perform public.update_user_settings(a, '{"cardFace":"face-nope"}'); raise exception 'expected unknown_skin';
  exception when raise_exception then assert sqlerrm = 'unknown_skin', sqlerrm; end;
  perform public.buy_item(a, 'win-gold');
  assert public.update_user_settings(a, '{"winEffect":"win-gold"}')->'settings'->>'winEffect' = 'win-gold';
  assert public.get_player_card(a, 'durak')->>'win' = 'win-gold';
  assert public.get_player_card(b, 'durak')->'felt' = 'null'::jsonb or public.get_player_card(b, 'durak')->>'felt' is null, 'felt only for premium';

  -- holiday promo: bonus on a pack bought while it runs (2 h grace), taken back on refund
  delete from public.coin_promos;
  assert public.get_coin_promo() = 'null'::jsonb or public.get_coin_promo() is null;
  insert into public.coin_promos (id, title, bonus_pct, starts_at, ends_at) values
    ('test-on', 'On', 30, now() - interval '1 day', now() + interval '1 day'),
    ('test-grace', 'Grace', 50, now() - interval '2 days', now() - interval '1 hour'),
    ('test-old', 'Old', 50, now() - interval '9 days', now() - interval '3 hours');
  assert public.get_coin_promo()->>'id' = 'test-on';
  assert (public.get_shop(b)->'promo'->>'bonusPct')::int = 30;
  c0 := (select coins from public.users where id = b);
  w := public.credit_star_purchase(b, 222, 'cc1100', 100, 'promo-1', 'test-on');
  assert (w->>'credited')::int = 1100 + 330 and (w->>'bonus')::int = 330, w::text;
  assert (public.credit_star_purchase(b, 222, 'cc500', 50, 'promo-2', 'test-grace')->>'bonus')::int = 250, 'grace period';
  assert (public.credit_star_purchase(b, 222, 'cc500', 50, 'promo-3', 'test-old')->>'bonus')::int = 0, 'too late';
  assert (public.credit_star_purchase(b, 222, 'cc500', 50, 'promo-4', 'nope')->>'credited')::int = 500, 'unknown promo';
  assert (public.credit_star_purchase(b, 222, 'cc500', 50, 'promo-5')->>'credited')::int = 500, 'no promo';
  assert (select coins from public.users where id = b) = c0 + 1430 + 750 + 500 + 500 + 500;
  assert (public.refund_star_purchase('promo-1')->>'taken')::int = 1430, 'refund takes the bonus too';
  assert (select promo_id from public.star_payments where charge_id = 'promo-3') is null;
  delete from public.coin_promos;

  -- referral paid when the friend comes back on a second day (no online game needed)
  perform public.upsert_telegram_user(555, 'Daily', null, null, null, 'uz', false);
  m := (select id from public.users where telegram_id = 555);
  assert public.apply_referral(m, (select ref_code from public.users where id = a));
  ca := (select coins from public.users where id = a);
  perform public.claim_daily(m);
  assert (select coins from public.users where id = a) = ca, 'not on the first day';
  update public.daily_bonus set last_day = public.econ_today() - 1 where user_id = m;
  perform public.claim_daily(m);
  assert (select coins from public.users where id = a) = ca + 100, 'inviter paid on day 2';
  assert exists (select 1 from public.coin_ledger where user_id = m and reason = 'referral_welcome');
  update public.daily_bonus set last_day = public.econ_today() - 1 where user_id = m;
  perform public.claim_daily(m);
  assert (select coins from public.users where id = a) = ca + 100, 'paid once';

  -- typed code: precise errors, pays at once if the friend was already active
  perform public.upsert_telegram_user(666, 'Typed', null, null, null, 'uz', false);
  k := (select id from public.users where telegram_id = 666);
  begin perform public.enter_referral_code(k, 'ffffffffff'); raise exception 'expected bad_code';
  exception when raise_exception then assert sqlerrm = 'bad_code', sqlerrm; end;
  begin perform public.enter_referral_code(k, (select ref_code from public.users where id = k)); raise exception 'expected own_code';
  exception when raise_exception then assert sqlerrm = 'own_code', sqlerrm; end;
  begin perform public.enter_referral_code(b, (select ref_code from public.users where id = a)); raise exception 'expected referral_too_late';
  exception when raise_exception then assert sqlerrm = 'referral_too_late', sqlerrm; end;
  update public.users set created_at = now() - interval '8 days' where id = k;
  begin perform public.enter_referral_code(k, (select ref_code from public.users where id = a)); raise exception 'expected referral_too_late';
  exception when raise_exception then assert sqlerrm = 'referral_too_late', sqlerrm; end;
  update public.users set created_at = now() where id = k;
  insert into public.daily_bonus (user_id, last_day, streak, total_days) values (k, public.econ_today() - 1, 2, 2);
  ca := (select coins from public.users where id = a);
  w := public.enter_referral_code(k, upper((select ref_code from public.users where id = a)));
  assert (select referred_by from public.users where id = k) = a;
  assert (select coins from public.users where id = a) = ca + 100, 'active friend pays at once';
  assert (select coins from public.users where id = k) = 50, 'welcome bonus';
  begin perform public.enter_referral_code(k, (select ref_code from public.users where id = b)); raise exception 'expected already_referred';
  exception when raise_exception then assert sqlerrm = 'already_referred', sqlerrm; end;

  -- detailed stats are a Premium perk
  begin perform public.get_detailed_stats(b); raise exception 'expected premium_required';
  exception when raise_exception then assert sqlerrm = 'premium_required', sqlerrm; end;
  prem := (select premium_until from public.users where id = b);
  update public.users set premium_until = now() + interval '1 day' where id = b;
  w := public.get_detailed_stats(b);
  assert (w->'periods'->'all'->>'played')::int = (select count(*) from public.game_history_players where user_id = b), w::text;
  assert jsonb_array_length(w->'recent') >= 1 and jsonb_array_length(w->'opponents') >= 1, w::text;
  update public.users set premium_until = prem where id = b;

  assert not has_function_privilege('authenticated', 'public.enter_referral_code(uuid, text)', 'execute');
  assert not has_function_privilege('anon', 'public.get_detailed_stats(uuid)', 'execute');
  assert not has_function_privilege('authenticated', 'public.pay_referral(uuid)', 'execute');
  assert has_function_privilege('service_role', 'public.get_coin_promo()', 'execute');
  assert (select sum(delta) from public.coin_ledger where user_id = a) = (select coins from public.users where id = a) - 5000, 'ledger + manual top-up';
end $$;

-- RLS as authenticated user 111
select set_config('request.jwt.claims', json_build_object('sub', (select id from public.users where telegram_id = 111), 'role', 'authenticated')::text, false);
set role authenticated;
do $$ begin
  assert (select count(*) from public.user_settings) = 1, 'sees only own settings';
  assert (select count(*) from public.users) = 5, 'sees public profiles';
  begin perform count(*) from public.coin_ledger; raise exception 'expected denied';
  exception when insufficient_privilege then null; end;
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
do $$ begin assert (select count(*) from public.user_settings) = 5, 'service role bypasses RLS'; end $$;
reset role;
\echo ALL DATABASE ASSERTIONS PASSED
SQL

# migrations must be re-runnable for the seed file
"${PSQL[@]}" -f database/migrations/0003_seed_catalog.sql
echo "→ seed is idempotent"
"${PSQL[@]}" -f database/migrations/0006_economy.sql -f database/migrations/0007_payments.sql
echo "→ 0006 and 0007 are re-runnable"
"${PSQL[@]}" -f database/migrations/0008_win_effect_kind.sql
"${PSQL[@]}" -f database/migrations/0009_seasons.sql
echo "→ 0008 and 0009 are re-runnable (run after 0006/0007 restores the latest functions)"
