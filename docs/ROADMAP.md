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

## Phase 2 — Дурак and multiplayer ✅

- ✅ `packages/game-engines/src/durak`: pure, deterministic engine for подкидной and переводной with an
  explicit rules config (first-bout limit 5/6, throw-in by everyone or by neighbours only, transfer rules,
  draw handling), `legalMoves`/`viewFor` (hidden hands), and unit tests including 1500 bot-vs-bot games
- ✅ Bot AI (`durak/bot.ts`, easy/normal) and an offline "play vs bots" mode in the Mini App
  (`/bot`, 1–5 bots). Runs entirely on the device and never touches rating or XP.
- ✅ Game server inside the API Worker (`workers/api/src/game-room.ts`): one `GameRoom` Durable Object per
  room (SQLite-backed, free plan), WebSocket Hibernation API, 60-second room tickets (JWT) instead of
  session tokens in URLs, hidden-hand filtering per seat, per-socket message budget, turn timers on DO
  alarms, three timeouts → autopilot, reconnection with the same seat, emotes.
- ✅ API: private rooms (6-character code + `t.me/<bot>/<app>?startapp=room_CODE` invite link), join by code,
  matchmaking (`Matchmaker` DO per game/variant/size; bots may fill a queue after 20 s), friend invites sent
  by the bot, rematch.
- ✅ Client: lobby (`/room/:code`), the same tables as the bot mode driven by the server, turn clock,
  reconnect banner, result screen with XP, rating change and unlocked achievements.
- ✅ Results are recorded only by the server (`record_game_result`, idempotent per match): history,
  statistics, XP, Elo rating (K=32, only when every seat is a human), weekly league points.

## Phase 3 — Козёл, 108, Тысяча ✅

- ✅ Engines in `packages/game-engines/src/{kozel,g108,thousand}`. Each file's header documents the exact
  variant it implements, and the same text is shown to players before a game. Options:
  - Козёл: CARD ARENA house rules (4-card hands with a stock, open/hidden trump, multi-card leads,
    beat-or-discard, four-of-a-suit out of turn); 1 на 1 or 2 на 2; the losing side of each game gets a
    penalty (30+ points −2, 1–29 −4, 0 −6; exactly 30 counts as "30 and more"), the first side to −12 loses
  - 108: exact-108 reset
  - Тысяча: bid step, barrel, bolts, 555
- ✅ Bots and the play-vs-bots mode: `/bot/kozel`, `/bot/108` and `/bot/1000`, with team seating for Козёл
  and the bidding/прикуп UI for Тысяча. Tests in `tests/unit/trick-games.test.ts` include full bot-vs-bot
  games.
- ✅ Online rooms for all four games through one adapter interface (`game-engines/src/online.ts`), tested
  with whole games per player count in `tests/unit/online-adapters.test.ts`. An online Козёл room plays a
  whole match to −12 penalties (1v1 or 2v2).
- ✅ Interface languages: Russian and Uzbek (Latin). `apps/miniapp/src/i18n`: Russian text is the key,
  `uz.ts` the dictionary; the choice lives on the device (Settings → Til / Язык), default from Telegram.

## Phase 4 — Social and progression (mostly done)

- ✅ Friends: requests by @username, accept/decline/remove, last-seen, invite to a room via the bot
- ✅ Daily missions (progress from real games, claim for XP), achievements with XP, match history in the profile
- ✅ Weekly leaderboard points (3 for a win, 1 for a draw)
- ✅ Table chat in every online room (lobby and game): plain text up to 200 characters, control/bidi characters
  stripped (`cleanChatText`), 1 line per second and 6 per 20 s per player, last 50 lines kept for reconnects
- ✅ Voice messages in table chat: up to 15 s, ≤120 KB, audio MIME allow-list checked on the server
  (`checkVoice`), shares the text rate limit; the last 20 clips are kept in Durable Object storage and
  fetched on demand (`voiceGet`). Never autoplayed. Needs testing on real iOS/Android Telegram clients
- ✅ CardCoin (CC), migration `0006_economy.sql`. Earned only: online games (rated win 20 / draw 10 / loss 5,
  games with bots 6 / 3 / 2, at most 300 CC a day from games), daily login bonus (7-day cycle 50…250, missing a day
  restarts it), invited friends (100 CC to the inviter and 50 CC to the friend after the friend's first finished
  online game; new accounts only, up to 50 friends) and achievement tiers. Not transferable, cannot be cashed
  out or bet, no effect on game results. Every change goes through `add_coins` and is written to `coin_ledger`.
- ✅ CardCoin packs for Telegram Stars (`0007_payments.sql`): 50⭐→500 … 2500⭐→37 500 CC. The Worker creates
  the XTR invoice; coins are credited only from the bot webhook's `successful_payment` (webhook secret derived
  from SESSION_SECRET, set automatically by the deployed Worker), once per Telegram charge id; refunds take the
  coins back. Bot `/start` replies with a Play button.
- ✅ Shop: card backs, table cloths, avatar frames and titles for CC; Premium (7 days 900 CC, 30 days 3000 CC):
  premium cosmetics, gold name, entrance animation in the lobby, premium emotes (checked by the game server
  from the signed room ticket), daily bonus ×2, +50% CC from games. Premium items stop showing when it ends.
- ✅ Tiered achievements: 11 tracks × 7 tiers (Bronze, Silver, Gold, Crown, Brilliant, Conqueror, King), values
  computed in SQL from server-recorded data; each tier pays CC once.
- ✅ Lobby seat changes: sit in an empty or bot seat at once; swap with another player only if they accept
  (request expires after 60 s). In 4-player Козёл the lobby groups seats into Team A and Team B
- ✅ Cosmetics earned by level, enforced in SQL (`check_cosmetic`, migration `0005_cosmetics.sql`):
  10 card backs and 7 table cloths
- ✅ Score sheet at the end of a match (Козёл, 108, Тысяча): every game/round/deal and the totals; the
  engines keep the log in their state, so online rooms show the same sheet
- ✅ Bigger cards that follow the screen width, deal-in and fly-in animations, a pulsing glow on whose turn it
  is, confetti for a win
- ✅ Vector card art (`packages/ui/src/art.ts`): suit shapes as SVG paths (no emoji fallback), classic pip
  layouts, original court-card designs (crown / tiara / plumed cap) and ornamented aces; every back has its own
  SVG pattern, medallion and emblem, Premium backs add a holographic foil. Showcase tilt (`TiltCard`), 3D
  flip in the home fan, glow on playable cards, metallic buttons, gradient hairlines, frosted header
- ⏳ Tournaments with brackets and bot notifications; blocking and reports; cosmetic unlocks beyond card skins

## Phase 5 — Hardening

Security audit, bundle and message-size optimisation, a **100 CCU / 25-room load test against a deployed
environment** (`tests/load`), free-tier usage measurements, and production rollout.

### Seasons, promos and premium perks (migrations 0008 + 0009)
- Seasonal collections (New Year Dec 1 – Jan 15, Navruz Mar 1 – Apr 5, Tashkent time): card back, card faces, table, win effect; sold only in season, kept forever.
- Card face themes (classic / New Year / Navruz / royal-premium) and victory animations (confetti, fireworks, gold, snow, tulips, card storm, crown) — others see the winner's effect.
- Sound emotes at the table (2 free, 6 premium).
- Premium: room design (host's felt for everyone in the room) and detailed stats page (`GET /v1/me/stats`).
- Holiday CC promos (`coin_promos`): bonus % named in the Stars invoice, 2 h grace, taken back on refund.
- Referral reward now on the friend's first online game OR second daily-bonus day; codes can be typed by hand within 7 days (`POST /v1/me/referral`).
- Voice messages: playback unlocked inside the tap, WebAudio fallback, prefetch of the latest five.
- Deploy: run 0008 on its own, then 0009. Do not re-run 0006/0007 afterwards without re-running 0008/0009.
