-- CARD ARENA — initial schema
-- Target: Supabase PostgreSQL 15+.
-- Real-time game events are NOT stored here: live state lives in Durable Objects;
-- only final results (game_history) are persisted.

begin;

create extension if not exists pgcrypto;   -- gen_random_uuid()
create extension if not exists citext;

-- ---------------------------------------------------------------- enums
create type public.game_type as enum ('durak', 'kozel', 'game108', 'thousand');
create type public.room_status as enum ('waiting', 'playing', 'finished', 'abandoned');
create type public.room_visibility as enum ('private', 'public', 'matchmaking', 'tournament');
create type public.friend_status as enum ('pending', 'accepted', 'blocked');
create type public.tournament_status as enum ('scheduled', 'registration', 'running', 'finished', 'cancelled');
create type public.game_result as enum ('win', 'loss', 'draw', 'abandoned');
create type public.report_reason as enum ('cheating', 'abuse', 'spam', 'inappropriate_name', 'other');
create type public.cosmetic_kind as enum ('card_back', 'card_face', 'table', 'avatar_frame', 'title');

-- ---------------------------------------------------------------- helpers
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------- users
create table public.users (
  id              uuid primary key default gen_random_uuid(),
  telegram_id     bigint not null unique check (telegram_id > 0),
  username        citext,
  first_name      text not null check (char_length(first_name) between 1 and 128),
  last_name       text check (char_length(last_name) <= 128),
  photo_url       text check (photo_url is null or photo_url ~ '^https://'),
  language_code   text check (char_length(language_code) <= 16),
  is_premium      boolean not null default false,
  xp              integer not null default 0 check (xp >= 0),
  level           smallint not null default 1 check (level between 1 and 100),
  title           text check (char_length(title) <= 64),
  is_banned       boolean not null default false,
  ban_reason      text,
  last_seen_at    timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index users_username_idx on public.users (username) where username is not null;
create index users_xp_idx on public.users (xp desc);
create trigger users_touch before update on public.users
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- user_settings
create table public.user_settings (
  user_id          uuid primary key references public.users (id) on delete cascade,
  theme            text not null default 'system' check (theme in ('system', 'dark', 'light')),
  language         text not null default 'ru' check (language in ('ru', 'en', 'uk')),
  sound            boolean not null default true,
  haptics          boolean not null default true,
  notifications    boolean not null default true,
  card_skin        text not null default 'classic' check (char_length(card_skin) <= 32),
  four_color_suits boolean not null default false,
  updated_at       timestamptz not null default now()
);
create trigger user_settings_touch before update on public.user_settings
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- user_statistics (one row per user per game)
create table public.user_statistics (
  user_id        uuid not null references public.users (id) on delete cascade,
  game_type      public.game_type not null,
  played         integer not null default 0 check (played >= 0),
  wins           integer not null default 0 check (wins >= 0),
  losses         integer not null default 0 check (losses >= 0),
  draws          integer not null default 0 check (draws >= 0),
  abandoned      integer not null default 0 check (abandoned >= 0),
  rating         integer not null default 1000 check (rating between 0 and 5000),
  best_streak    integer not null default 0 check (best_streak >= 0),
  current_streak integer not null default 0 check (current_streak >= 0),
  last_played_at timestamptz,
  updated_at     timestamptz not null default now(),
  primary key (user_id, game_type),
  check (wins + losses + draws + abandoned <= played)
);
create index user_statistics_rating_idx on public.user_statistics (game_type, rating desc);
create trigger user_statistics_touch before update on public.user_statistics
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- friends
-- One row per direction of a relationship request.
-- requester -> addressee. 'blocked' rows mean requester blocked addressee.
create table public.friends (
  requester_id uuid not null references public.users (id) on delete cascade,
  addressee_id uuid not null references public.users (id) on delete cascade,
  status       public.friend_status not null default 'pending',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (requester_id, addressee_id),
  check (requester_id <> addressee_id)
);
create index friends_addressee_idx on public.friends (addressee_id, status);
create trigger friends_touch before update on public.friends
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- user_reports
create table public.user_reports (
  id          bigint generated always as identity primary key,
  reporter_id uuid not null references public.users (id) on delete cascade,
  reported_id uuid not null references public.users (id) on delete cascade,
  reason      public.report_reason not null,
  details     text check (char_length(details) <= 1000),
  room_id     uuid,
  resolved    boolean not null default false,
  created_at  timestamptz not null default now(),
  check (reporter_id <> reported_id)
);
create index user_reports_open_idx on public.user_reports (created_at) where not resolved;
-- one open report per reporter/reported pair per day is enforced in the API layer

-- ---------------------------------------------------------------- game_rooms
-- Room *metadata* (code, owner, config). Live state lives in a Durable Object keyed by id.
create table public.game_rooms (
  id            uuid primary key default gen_random_uuid(),
  code          text not null check (code ~ '^[A-Z0-9]{6}$'),
  owner_id      uuid references public.users (id) on delete set null,
  game_type     public.game_type not null,
  variant       text not null default 'classic' check (char_length(variant) <= 32),
  visibility    public.room_visibility not null default 'private',
  status        public.room_status not null default 'waiting',
  max_players   smallint not null check (max_players between 2 and 6),
  rules         jsonb not null default '{}'::jsonb check (jsonb_typeof(rules) = 'object'),
  tournament_id uuid,
  created_at    timestamptz not null default now(),
  started_at    timestamptz,
  finished_at   timestamptz
);
-- room codes must be unique among rooms that are still alive
create unique index game_rooms_active_code_uidx on public.game_rooms (code)
  where status in ('waiting', 'playing');
create index game_rooms_matchmaking_idx on public.game_rooms (game_type, variant, created_at)
  where status = 'waiting' and visibility = 'matchmaking';
create index game_rooms_owner_idx on public.game_rooms (owner_id, created_at desc);

-- ---------------------------------------------------------------- game_history (final results only)
create table public.game_history (
  id           uuid primary key default gen_random_uuid(),
  room_id      uuid references public.game_rooms (id) on delete set null,
  game_type    public.game_type not null,
  variant      text not null,
  player_count smallint not null check (player_count between 2 and 6),
  rules        jsonb not null default '{}'::jsonb,
  started_at   timestamptz not null,
  finished_at  timestamptz not null,
  duration_s   integer generated always as (greatest(0, extract(epoch from (finished_at - started_at))::integer)) stored,
  summary      jsonb not null default '{}'::jsonb,  -- compact final scores, NOT a move log
  created_at   timestamptz not null default now(),
  check (finished_at >= started_at)
);
create index game_history_finished_idx on public.game_history (finished_at desc);

create table public.game_history_players (
  game_id       uuid not null references public.game_history (id) on delete cascade,
  user_id       uuid not null references public.users (id) on delete cascade,
  seat          smallint not null check (seat between 0 and 5),
  team          smallint check (team in (0, 1)),
  result        public.game_result not null,
  place         smallint check (place between 1 and 6),
  score         integer,
  xp_gained     integer not null default 0 check (xp_gained >= 0),
  rating_before integer not null,
  rating_after  integer not null,
  primary key (game_id, user_id),
  unique (game_id, seat)
);
create index game_history_players_user_idx on public.game_history_players (user_id, game_id);

-- ---------------------------------------------------------------- leaderboard (weekly snapshots)
-- All-time leaderboard is read live from user_statistics.rating.
-- Weekly leaderboard accumulates points per ISO week; old weeks are kept for history.
create table public.leaderboard (
  week_start  date not null check (extract(isodow from week_start) = 1),
  game_type   public.game_type not null,
  user_id     uuid not null references public.users (id) on delete cascade,
  points      integer not null default 0,
  wins        integer not null default 0 check (wins >= 0),
  played      integer not null default 0 check (played >= 0),
  league      text not null default 'bronze',
  updated_at  timestamptz not null default now(),
  primary key (week_start, game_type, user_id)
);
create index leaderboard_rank_idx on public.leaderboard (week_start, game_type, points desc, wins desc);

-- ---------------------------------------------------------------- achievements
create table public.achievements (
  id          text primary key check (id ~ '^[a-z0-9_]{2,48}$'),
  title       text not null,
  description text not null,
  icon        text not null default 'trophy',
  game_type   public.game_type,               -- null = any game
  goal        integer not null default 1 check (goal > 0),
  xp_reward   integer not null default 0 check (xp_reward >= 0),
  is_hidden   boolean not null default false,
  sort_order  integer not null default 0
);

create table public.user_achievements (
  user_id        uuid not null references public.users (id) on delete cascade,
  achievement_id text not null references public.achievements (id) on delete cascade,
  progress       integer not null default 0 check (progress >= 0),
  unlocked_at    timestamptz,
  primary key (user_id, achievement_id)
);
create index user_achievements_unlocked_idx on public.user_achievements (user_id) where unlocked_at is not null;

-- ---------------------------------------------------------------- daily missions
create table public.daily_missions (
  id          text primary key check (id ~ '^[a-z0-9_]{2,48}$'),
  title       text not null,
  description text not null,
  game_type   public.game_type,
  goal        integer not null check (goal > 0),
  xp_reward   integer not null check (xp_reward >= 0),
  active      boolean not null default true
);

create table public.user_daily_missions (
  user_id     uuid not null references public.users (id) on delete cascade,
  mission_id  text not null references public.daily_missions (id) on delete cascade,
  day         date not null,
  progress    integer not null default 0 check (progress >= 0),
  completed_at timestamptz,
  claimed_at  timestamptz,
  primary key (user_id, day, mission_id),
  check (claimed_at is null or completed_at is not null)
);

-- ---------------------------------------------------------------- cosmetics (earned only, never sold for gambling currency)
create table public.cosmetic_items (
  id          text primary key check (id ~ '^[a-z0-9_-]{2,48}$'),
  kind        public.cosmetic_kind not null,
  title       text not null,
  unlock_rule jsonb not null default '{}'::jsonb,  -- e.g. {"level": 10} or {"achievement": "first_win"}
  sort_order  integer not null default 0
);

create table public.user_cosmetics (
  user_id     uuid not null references public.users (id) on delete cascade,
  item_id     text not null references public.cosmetic_items (id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

-- ---------------------------------------------------------------- tournaments
create table public.tournaments (
  id                uuid primary key default gen_random_uuid(),
  title             text not null check (char_length(title) between 3 and 96),
  game_type         public.game_type not null,
  variant           text not null default 'classic',
  status            public.tournament_status not null default 'scheduled',
  format            text not null default 'single_elimination'
                    check (format in ('single_elimination', 'swiss', 'round_robin')),
  max_players       smallint not null check (max_players between 4 and 128),
  rules             jsonb not null default '{}'::jsonb,
  xp_prize          integer not null default 0 check (xp_prize >= 0),   -- XP/cosmetics only, no money
  registration_opens_at timestamptz,
  starts_at         timestamptz not null,
  finished_at       timestamptz,
  created_by        uuid references public.users (id) on delete set null,
  created_at        timestamptz not null default now()
);
create index tournaments_status_idx on public.tournaments (status, starts_at);

alter table public.game_rooms
  add constraint game_rooms_tournament_fk foreign key (tournament_id)
  references public.tournaments (id) on delete set null;

create table public.tournament_players (
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  user_id       uuid not null references public.users (id) on delete cascade,
  seed          smallint,
  eliminated    boolean not null default false,
  final_place   smallint check (final_place > 0),
  points        integer not null default 0,
  joined_at     timestamptz not null default now(),
  primary key (tournament_id, user_id)
);
create index tournament_players_user_idx on public.tournament_players (user_id);

commit;
