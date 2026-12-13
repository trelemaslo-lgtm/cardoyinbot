-- CARD ARENA — online play: rooms, results (stats, rating, XP, weekly leaderboard, achievements,
-- daily missions), match history and friends.
-- All functions are SECURITY DEFINER and executable ONLY by service_role (the Cloudflare Worker).
-- Results are computed by the authoritative game server; the client never submits them.

begin;

-- One result per finished game, even if the server retries the call.
alter table public.game_history add column if not exists match_key text;
create unique index if not exists game_history_match_key_uidx on public.game_history (match_key) where match_key is not null;
alter table public.game_history add column if not exists rated boolean not null default true;

-- ---------------------------------------------------------------- rooms
create or replace function public.create_room(
  p_owner uuid, p_code text, p_game public.game_type, p_variant text,
  p_visibility public.room_visibility, p_max smallint, p_rules jsonb
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  insert into public.game_rooms (code, owner_id, game_type, variant, visibility, max_players, rules)
  values (p_code, p_owner, p_game, p_variant, p_visibility, p_max, coalesce(p_rules, '{}'::jsonb))
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'code_taken' using errcode = 'P0001';
end $$;

create or replace function public.set_room_status(p_room_id uuid, p_status public.room_status) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.game_rooms set
    status = p_status,
    started_at = case when p_status = 'playing' then coalesce(started_at, now()) else started_at end,
    finished_at = case when p_status in ('finished', 'abandoned') then now() else finished_at end
  where id = p_room_id
$$;

-- ---------------------------------------------------------------- results
-- p_payload: {
--   matchKey, gameType, variant, rules, rated, withFriend, startedAt, finishedAt, playerCount, summary,
--   players: [{ userId, seat, team, result: win|loss|draw|abandoned, place, score }]   -- humans only
-- }
create or replace function public.record_game_result(p_room_id uuid, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_game     public.game_type := (p_payload->>'gameType')::public.game_type;
  v_rated    boolean := coalesce((p_payload->>'rated')::boolean, false);
  v_friend   boolean := coalesce((p_payload->>'withFriend')::boolean, false);
  v_week     date := date_trunc('week', now() at time zone 'utc')::date;
  v_today    date := (now() at time zone 'utc')::date;
  v_game_id  uuid;
  v_n        integer;
  v_out      jsonb := '[]'::jsonb;
  p          record;
  q          record;
  v_delta    numeric;
  v_xp       integer;
  v_new      integer;
  v_unlocked jsonb;
  a          record;
  v_progress integer;
  v_wins     integer;
  v_was      timestamptz;
begin
  select id into v_game_id from public.game_history where match_key = p_payload->>'matchKey';
  if v_game_id is not null then
    return jsonb_build_object('gameId', v_game_id, 'duplicate', true, 'players', '[]'::jsonb);
  end if;

  insert into public.game_history (room_id, game_type, variant, player_count, rules, started_at, finished_at, summary, match_key, rated)
  values (p_room_id, v_game, left(coalesce(p_payload->>'variant', 'classic'), 32),
          (p_payload->>'playerCount')::smallint, coalesce(p_payload->'rules', '{}'::jsonb),
          (p_payload->>'startedAt')::timestamptz, (p_payload->>'finishedAt')::timestamptz,
          coalesce(p_payload->'summary', '{}'::jsonb), p_payload->>'matchKey', v_rated)
  returning id into v_game_id;

  drop table if exists _res;
  create temp table _res on commit drop as
  select (x->>'userId')::uuid as user_id, (x->>'seat')::smallint as seat, (x->>'team')::smallint as team,
         (x->>'result')::public.game_result as result, (x->>'place')::smallint as place,
         (x->>'score')::integer as score,
         s.rating as rating_before,
         case (x->>'result') when 'win' then 0 when 'draw' then 1 when 'loss' then 2 else 3 end as rk
  from jsonb_array_elements(p_payload->'players') x
  join public.user_statistics s on s.user_id = (x->>'userId')::uuid and s.game_type = v_game;
  select count(*) into v_n from _res;

  for p in select * from _res order by seat loop
    -- Elo against every other human at the table (teammates excluded).
    v_delta := 0;
    if v_rated and v_n > 1 then
      for q in select * from _res r2 where r2.user_id <> p.user_id and (p.team is null or r2.team is distinct from p.team) loop
        v_delta := v_delta + (
          case when (p.rk, coalesce(p.place, 9)) < (q.rk, coalesce(q.place, 9)) then 1
               when (p.rk, coalesce(p.place, 9)) = (q.rk, coalesce(q.place, 9)) then 0.5 else 0 end
          - 1 / (1 + power(10, (q.rating_before - p.rating_before) / 400.0)));
      end loop;
      v_delta := v_delta * 32 / greatest(1, (select count(*) from _res r where r.user_id <> p.user_id and (p.team is null or r.team is distinct from p.team)));
    end if;
    v_new := least(5000, greatest(0, p.rating_before + round(v_delta)::integer));
    v_xp := case p.result when 'win' then 60 when 'draw' then 30 when 'loss' then 20 else 0 end;
    if not v_rated then v_xp := v_xp / 2; end if;

    if v_rated then
      update public.user_statistics set
        played = played + 1,
        wins = wins + (p.result = 'win')::int,
        losses = losses + (p.result = 'loss')::int,
        draws = draws + (p.result = 'draw')::int,
        abandoned = abandoned + (p.result = 'abandoned')::int,
        current_streak = case when p.result = 'win' then current_streak + 1 else 0 end,
        best_streak = greatest(best_streak, case when p.result = 'win' then current_streak + 1 else 0 end),
        rating = v_new,
        last_played_at = now()
      where user_id = p.user_id and game_type = v_game;

      insert into public.leaderboard as l (week_start, game_type, user_id, points, wins, played)
      values (v_week, v_game, p.user_id,
              case p.result when 'win' then 3 when 'draw' then 1 else 0 end, (p.result = 'win')::int, 1)
      on conflict (week_start, game_type, user_id) do update set
        points = l.points + excluded.points, wins = l.wins + excluded.wins, played = l.played + 1,
        league = case when l.points + excluded.points >= 60 then 'gold' when l.points + excluded.points >= 25 then 'silver' else 'bronze' end,
        updated_at = now();
    end if;

    -- Achievements (progress is recomputed from statistics where possible).
    v_unlocked := '[]'::jsonb;
    select coalesce(sum(wins), 0) into v_wins from public.user_statistics where user_id = p.user_id;
    for a in select * from public.achievements loop
      v_progress := case a.id
        when 'first_game'    then 1
        when 'first_win'     then case when p.result = 'win' or v_wins > 0 then 1 else 0 end
        when 'durak_10_wins' then (select wins from public.user_statistics where user_id = p.user_id and game_type = 'durak')
        when 'kozel_team_10' then (select wins from public.user_statistics where user_id = p.user_id and game_type = 'kozel')
        when 'thousand_1000' then (select least(1, wins) from public.user_statistics where user_id = p.user_id and game_type = 'thousand')
        when 'streak_5'      then (select max(best_streak) from public.user_statistics where user_id = p.user_id)
        when 'games_100'     then (select count(*) from public.game_history_players where user_id = p.user_id) + 1
        else null end;
      continue when v_progress is null;
      v_was := (select unlocked_at from public.user_achievements where user_id = p.user_id and achievement_id = a.id);
      insert into public.user_achievements as ua (user_id, achievement_id, progress, unlocked_at)
      values (p.user_id, a.id, least(v_progress, a.goal), case when v_progress >= a.goal then now() end)
      on conflict (user_id, achievement_id) do update set
        progress = greatest(ua.progress, excluded.progress),
        unlocked_at = coalesce(ua.unlocked_at, excluded.unlocked_at);
      if v_progress >= a.goal and v_was is null then
        v_xp := v_xp + a.xp_reward;
        v_unlocked := v_unlocked || jsonb_build_object('id', a.id, 'title', a.title, 'xp', a.xp_reward);
      end if;
    end loop;

    -- Daily missions: progress only; XP is granted when the player claims it.
    insert into public.user_daily_missions as m (user_id, mission_id, day, progress)
    select p.user_id, d.id, v_today, 1
    from public.daily_missions d
    where d.active and (d.game_type is null or d.game_type = v_game)
      and (d.id <> 'win_1' or p.result = 'win')
      and (d.id <> 'with_friend' or v_friend)
    on conflict (user_id, day, mission_id) do update set progress = m.progress + 1;
    update public.user_daily_missions m set completed_at = now()
    from public.daily_missions d
    where m.mission_id = d.id and m.user_id = p.user_id and m.day = v_today
      and m.completed_at is null and m.progress >= d.goal;

    update public.users set xp = xp + v_xp where id = p.user_id;

    insert into public.game_history_players (game_id, user_id, seat, team, result, place, score, xp_gained, rating_before, rating_after)
    values (v_game_id, p.user_id, p.seat, p.team, p.result, p.place, p.score, v_xp, p.rating_before,
            case when v_rated then v_new else p.rating_before end);

    v_out := v_out || jsonb_build_object('userId', p.user_id, 'xpGained', v_xp, 'ratingBefore', p.rating_before,
                                         'ratingAfter', case when v_rated then v_new else p.rating_before end,
                                         'unlocked', v_unlocked);
  end loop;

  if p_room_id is not null then
    update public.game_rooms set status = 'finished', finished_at = now() where id = p_room_id;
  end if;
  return jsonb_build_object('gameId', v_game_id, 'duplicate', false, 'players', v_out);
end $$;

-- ---------------------------------------------------------------- history
create or replace function public.get_history(p_user_id uuid, p_limit integer default 20) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(row order by (row->>'finishedAt') desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'gameId', h.id, 'gameType', h.game_type, 'variant', h.variant, 'finishedAt', h.finished_at,
      'durationS', h.duration_s, 'rated', h.rated, 'result', me.result, 'place', me.place, 'score', me.score,
      'xpGained', me.xp_gained, 'ratingDelta', me.rating_after - me.rating_before,
      'players', (select jsonb_agg(jsonb_build_object('firstName', u.first_name, 'result', o.result, 'seat', o.seat) order by o.seat)
                  from public.game_history_players o join public.users u on u.id = o.user_id where o.game_id = h.id)
    ) as row
    from public.game_history_players me
    join public.game_history h on h.id = me.game_id
    where me.user_id = p_user_id
    order by h.finished_at desc
    limit least(greatest(p_limit, 1), 50)
  ) t
$$;

-- ---------------------------------------------------------------- progress (missions + achievements)
create or replace function public.get_progress(p_user_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'missions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'title', d.title, 'description', d.description, 'goal', d.goal, 'xpReward', d.xp_reward,
        'progress', least(coalesce(m.progress, 0), d.goal), 'completed', m.completed_at is not null,
        'claimed', m.claimed_at is not null) order by d.id)
      from public.daily_missions d
      left join public.user_daily_missions m
        on m.mission_id = d.id and m.user_id = p_user_id and m.day = (now() at time zone 'utc')::date
      where d.active), '[]'::jsonb),
    'achievements', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'title', a.title, 'description', a.description, 'icon', a.icon, 'goal', a.goal,
        'xpReward', a.xp_reward, 'progress', coalesce(ua.progress, 0), 'unlockedAt', ua.unlocked_at) order by a.sort_order)
      from public.achievements a
      left join public.user_achievements ua on ua.achievement_id = a.id and ua.user_id = p_user_id
      where not a.is_hidden or ua.unlocked_at is not null), '[]'::jsonb)
  )
$$;

create or replace function public.claim_mission(p_user_id uuid, p_mission text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_xp integer;
begin
  update public.user_daily_missions m set claimed_at = now()
  from public.daily_missions d
  where m.mission_id = d.id and m.user_id = p_user_id and m.mission_id = p_mission
    and m.day = (now() at time zone 'utc')::date and m.completed_at is not null and m.claimed_at is null
  returning d.xp_reward into v_xp;
  if v_xp is null then
    raise exception 'mission_not_claimable' using errcode = 'P0001';
  end if;
  update public.users set xp = xp + v_xp where id = p_user_id;
  return public.get_progress(p_user_id);
end $$;

-- ---------------------------------------------------------------- friends
create or replace function public.get_friends(p_user_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with rel as (
    select case when f.requester_id = p_user_id then f.addressee_id else f.requester_id end as other,
           f.status, f.requester_id = p_user_id as outgoing
    from public.friends f
    where (f.requester_id = p_user_id or f.addressee_id = p_user_id) and f.status <> 'blocked'
  ), people as (
    select rel.*, jsonb_build_object('id', u.id, 'firstName', u.first_name, 'username', u.username,
             'photoUrl', u.photo_url, 'level', u.level, 'lastSeenAt', u.last_seen_at) as j
    from rel join public.users u on u.id = rel.other and not u.is_banned
  )
  select jsonb_build_object(
    'friends',  coalesce((select jsonb_agg(j order by j->>'firstName') from people where status = 'accepted'), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(j) from people where status = 'pending' and not outgoing), '[]'::jsonb),
    'outgoing', coalesce((select jsonb_agg(j) from people where status = 'pending' and outgoing), '[]'::jsonb))
$$;

-- Request by username or by user id. If the other side already asked us, the friendship is accepted.
create or replace function public.friend_request(p_user_id uuid, p_username text, p_target uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_target uuid := p_target;
begin
  if v_target is null then
    select id into v_target from public.users where username = ltrim(p_username, '@')::citext and not is_banned;
  end if;
  if v_target is null or not exists (select 1 from public.users where id = v_target and not is_banned) then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;
  if v_target = p_user_id then
    raise exception 'cannot_add_self' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.friends where requester_id = v_target and addressee_id = p_user_id and status = 'blocked') then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.friends where requester_id = v_target and addressee_id = p_user_id and status = 'pending') then
    update public.friends set status = 'accepted' where requester_id = v_target and addressee_id = p_user_id;
  elsif not exists (select 1 from public.friends where (requester_id = p_user_id and addressee_id = v_target)
                                                   or (requester_id = v_target and addressee_id = p_user_id)) then
    insert into public.friends (requester_id, addressee_id) values (p_user_id, v_target);
  end if;
  return public.get_friends(p_user_id);
end $$;

create or replace function public.friend_respond(p_user_id uuid, p_other uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_accept then
    update public.friends set status = 'accepted'
    where requester_id = p_other and addressee_id = p_user_id and status = 'pending';
  else
    delete from public.friends where requester_id = p_other and addressee_id = p_user_id and status = 'pending';
  end if;
  return public.get_friends(p_user_id);
end $$;

create or replace function public.friend_remove(p_user_id uuid, p_other uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.friends
  where status <> 'blocked'
    and ((requester_id = p_user_id and addressee_id = p_other) or (requester_id = p_other and addressee_id = p_user_id));
  return public.get_friends(p_user_id);
end $$;

-- Telegram id of an accepted friend (used by the Worker to send a room invite through the bot). Never sent to clients.
create or replace function public.friend_telegram_id(p_user_id uuid, p_friend uuid) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select u.telegram_id from public.users u
  where u.id = p_friend and not u.is_banned and exists (
    select 1 from public.friends f where f.status = 'accepted'
      and ((f.requester_id = p_user_id and f.addressee_id = p_friend) or (f.requester_id = p_friend and f.addressee_id = p_user_id)))
$$;

-- Lightweight profile for tickets/lobbies: name, photo, level and the rating for one game.
create or replace function public.get_player_card(p_user_id uuid, p_game public.game_type) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', u.id, 'firstName', u.first_name, 'photoUrl', u.photo_url, 'level', u.level,
                            'rating', coalesce(s.rating, 1000), 'isBanned', u.is_banned)
  from public.users u
  left join public.user_statistics s on s.user_id = u.id and s.game_type = p_game
  where u.id = p_user_id
$$;

-- ---------------------------------------------------------------- lock down
do $$
declare f text;
begin
  foreach f in array array[
    'public.create_room(uuid, text, public.game_type, text, public.room_visibility, smallint, jsonb)',
    'public.set_room_status(uuid, public.room_status)',
    'public.record_game_result(uuid, jsonb)',
    'public.get_history(uuid, integer)',
    'public.get_progress(uuid)',
    'public.claim_mission(uuid, text)',
    'public.get_friends(uuid)',
    'public.friend_request(uuid, text, uuid)',
    'public.friend_respond(uuid, uuid, boolean)',
    'public.friend_remove(uuid, uuid)',
    'public.friend_telegram_id(uuid, uuid)',
    'public.get_player_card(uuid, public.game_type)'
  ] loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', f);
    end if;
  end loop;
end $$;

commit;
