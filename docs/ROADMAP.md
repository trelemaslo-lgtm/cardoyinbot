# Roadmap

Each phase ends with a working, tested project.

## Phase 1 — Foundation ✅

- [x] pnpm monorepo with the required layout (`apps`, `packages`, `workers`, `database`, `tests`, `docs`)
- [x] Telegram Mini App shell: SDK init, theme sync, BackButton, haptics, safe areas, deep links
- [x] Premium UI: black + gold / white + blue, glassmorphism, animated card fan, page transitions;
      all 9 sections navigable (Home, Games, Play Online, Create Room, Friends, Tournaments,
      Leaderboard, Profile, Settings) plus game detail pages
- [x] Authentication: server-side initData HMAC, session JWT, bans, rate limits, CORS
- [x] Database: full schema, constraints and indexes, SECURITY DEFINER RPCs, RLS policies, catalogue seed
- [x] Profile, XP/level/league display, per-game statistics, persisted settings, live leaderboard API
- [x] Bot: `/start` with deep links, `/invite`, `/help`, authenticated internal notification endpoint
- [x] Tests: 23 unit and integration tests, SQL/RLS assertion suite, CI workflow

## Phase 2 — Дурак and multiplayer (in progress)

- ✅ `packages/game-engines/src/durak`: pure, deterministic engine for подкидной and переводной with an
  explicit rules config (first-bout limit 5/6, throw-in by everyone or by neighbours only, transfer rules,
  draw handling), `legalMoves`/`viewFor` (hidden hands), and unit tests including 1500 bot-vs-bot games
- ✅ Bot AI (`durak/bot.ts`, easy/normal) and an offline "play vs bots" mode in the Mini App
  (`/bot`, 1–5 bots). Runs entirely on the device and never touches rating or XP.
- `workers/game-server`: Durable Object per room, WebSocket Hibernation API, JWT on connect, per-client
  `seq` for duplicate-move protection, hidden-hand filtering, turn timers on DO alarms, reconnection grace
- API: create room (code + invite link), join by code, matchmaking queue
- Client: game table, drag/tap to play, animations, reconnection UI
- Results → `game_history`, statistics, XP, rating

## Phase 3 — Козёл, 108, Тысяча (in progress)

- ✅ Engines in `packages/game-engines/src/{kozel,g108,thousand}`. Each file's header documents the exact
  variant it implements, and the same text is shown to players before a game. Options:
  - Козёл: CARD ARENA house rules (4-card hands with a stock, open/hidden trump, multi-card leads,
    beat-or-discard, four-of-a-suit out of turn)
  - 108: exact-108 reset
  - Тысяча: bid step, barrel, bolts, 555
- ✅ Bots and the play-vs-bots mode: `/bot/kozel`, `/bot/108` and `/bot/1000`, with team seating for Козёл
  and the bidding/прикуп UI for Тысяча. Tests in `tests/unit/trick-games.test.ts` include full bot-vs-bot
  games.
- ⏳ Online rooms for all four games (same engines inside Durable Objects).

## Phase 4 — Social and progression

Friends (requests, accept, block, report), achievements and daily missions processing, weekly leagues,
tournaments with brackets and bot notifications, cosmetic unlocks.

## Phase 5 — Hardening

Security audit, bundle and message-size optimisation, a **100 CCU / 25-room load test against a deployed
environment** (`tests/load`), free-tier usage measurements, and production rollout.
