-- CARD ARENA — Row Level Security.
--
-- Access model:
--   * The Cloudflare Worker uses the service_role key, which bypasses RLS. All writes go through it.
--   * The browser never receives a Supabase key in Phase 1. These policies are defence in depth:
--     if a Supabase-signed JWT for a user (role=authenticated, sub=<users.id>) is ever issued,
--     that user can read only what is listed below and can write nothing directly.
--   * anon gets nothing.

begin;

alter table public.users               enable row level security;
alter table public.user_settings       enable row level security;
alter table public.user_statistics     enable row level security;
alter table public.friends             enable row level security;
alter table public.user_reports        enable row level security;
alter table public.game_rooms          enable row level security;
alter table public.game_history        enable row level security;
alter table public.game_history_players enable row level security;
alter table public.leaderboard         enable row level security;
alter table public.achievements        enable row level security;
alter table public.user_achievements   enable row level security;
alter table public.daily_missions      enable row level security;
alter table public.user_daily_missions enable row level security;
alter table public.cosmetic_items      enable row level security;
alter table public.user_cosmetics      enable row level security;
alter table public.tournaments         enable row level security;
alter table public.tournament_players  enable row level security;

-- Supabase grants broad table privileges to anon/authenticated by default; remove writes.
revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
revoke all on all tables in schema public from anon;

-- Helper: the current user's id from the JWT `sub` claim (null when absent / not a uuid).
create or replace function public.current_user_id() returns uuid
language sql stable as $$
  select case
    when coalesce(current_setting('request.jwt.claims', true), '') = '' then null
    when (current_setting('request.jwt.claims', true)::jsonb ->> 'sub') ~* '^[0-9a-f-]{36}$'
      then (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')::uuid
    else null
  end
$$;

-- users: any signed-in user can see public profile rows of non-banned users (needed for lobbies/leaderboards).
create policy users_select_authenticated on public.users
  for select to authenticated using (not is_banned or id = public.current_user_id());

-- settings: own row only.
create policy user_settings_select_own on public.user_settings
  for select to authenticated using (user_id = public.current_user_id());

-- statistics: public to signed-in users (shown on profiles / leaderboards).
create policy user_statistics_select on public.user_statistics
  for select to authenticated using (true);

-- friends: rows you are part of; blocks are visible only to the blocker.
create policy friends_select_own on public.friends
  for select to authenticated using (
    requester_id = public.current_user_id()
    or (addressee_id = public.current_user_id() and status <> 'blocked')
  );

-- reports: reporters see their own submissions.
create policy user_reports_select_own on public.user_reports
  for select to authenticated using (reporter_id = public.current_user_id());

-- rooms: public/matchmaking/tournament rooms are discoverable; private rooms only to their owner
-- (joining a private room requires the code and is validated by the API, not by table reads).
create policy game_rooms_select on public.game_rooms
  for select to authenticated using (visibility <> 'private' or owner_id = public.current_user_id());

-- history: games you played in. A SECURITY DEFINER helper avoids a self-referencing
-- policy on game_history_players (which would recurse infinitely).
create or replace function public.my_game_ids() returns setof uuid
language sql stable security definer
set search_path = public, pg_temp
as $$
  select game_id from public.game_history_players where user_id = public.current_user_id()
$$;
revoke all on function public.my_game_ids() from public;
grant execute on function public.my_game_ids() to authenticated;

create policy game_history_players_select_own on public.game_history_players
  for select to authenticated using (game_id in (select public.my_game_ids()));
create policy game_history_select_participant on public.game_history
  for select to authenticated using (id in (select public.my_game_ids()));

-- leaderboards, catalogues and tournaments: readable by signed-in users.
create policy leaderboard_select on public.leaderboard for select to authenticated using (true);
create policy achievements_select on public.achievements for select to authenticated using (not is_hidden);
create policy daily_missions_select on public.daily_missions for select to authenticated using (active);
create policy cosmetic_items_select on public.cosmetic_items for select to authenticated using (true);
create policy tournaments_select on public.tournaments for select to authenticated using (true);
create policy tournament_players_select on public.tournament_players for select to authenticated using (true);

-- per-user progress: own rows only.
create policy user_achievements_select_own on public.user_achievements
  for select to authenticated using (user_id = public.current_user_id());
create policy user_daily_missions_select_own on public.user_daily_missions
  for select to authenticated using (user_id = public.current_user_id());
create policy user_cosmetics_select_own on public.user_cosmetics
  for select to authenticated using (user_id = public.current_user_id());

commit;
