# CARD ARENA

A Telegram Mini App for classic card games — **Дурак** (подкидной / переводной), **Козёл**, **108** and **Тысяча** —
played with friends or random opponents. No poker, no casino mechanics, no real money: progression is XP,
leagues, achievements and earned cosmetics only.

| | |
|---|---|
| Frontend | React 19 · TypeScript · Vite · Tailwind CSS 4 · Framer Motion · Telegram WebApp SDK |
| Backend | Cloudflare Workers (API, bot) · Durable Objects + WebSocket (game server, Phase 2) |
| Data | Supabase PostgreSQL with RLS; live game state stays in Durable Objects |
| Hosting | Cloudflare Pages + Workers, all on free tiers |

<p>
  <img src="docs/screenshots/dark-home.png" width="200" alt="Home, dark theme">
  <img src="docs/screenshots/dark-create-room.png" width="200" alt="Create room">
  <img src="docs/screenshots/light-profile.png" width="200" alt="Profile, light theme">
  <img src="docs/screenshots/light-settings.png" width="200" alt="Settings, light theme">
</p>

## Status

**Phase 1 is done**: project structure, Mini App shell, premium UI (black + gold / white + blue),
Telegram authentication with server-side initData HMAC verification, database schema, migrations and RLS,
and the Telegram bot. See [docs/ROADMAP.md](docs/ROADMAP.md) for what each later phase adds.

Screens whose backend ships later (matchmaking, rooms, friends, tournaments) are shown with a clear
**«Фаза N»** marker and locked actions. No buttons pretend to work, and there are no fake players or
simulated online counts.

## Repository layout

```
apps/
  miniapp/          React Mini App (Cloudflare Pages)
  telegram-bot/     Bot webhook Worker: /start, deep links, invites, notifications
packages/
  shared-types/     API contracts, game catalogue, XP/league maths, settings validation
  ui/               PlayingCard component (faces, earned card backs, 4-colour suits)
  game-engines/     Rule engines (Phase 2–3)
workers/
  api/              REST API Worker: auth, profile, settings, leaderboard
  game-server/      Durable Object rooms over WebSocket (Phase 2)
database/
  migrations/       0001 schema · 0002 functions · 0003 catalogue seed
  policies/         Row Level Security
tests/
  unit/ integration/ load/
scripts/            test-migrations.sh · sign-init-data.ts · dev-postgrest.ts
docs/               setup, deployment, architecture, roadmap, screenshots
```

## Quick start

```bash
pnpm install
pnpm test          # unit + integration tests (auth, sessions, API routes, settings, progression)
pnpm typecheck
pnpm build         # Mini App bundle + dry-run bundles for both Workers
pnpm db:test       # applies every migration to a local Postgres and runs SQL/RLS assertions
```

To run the whole stack locally (no Supabase account needed), see **[docs/SETUP.md](docs/SETUP.md)**.
To deploy, see **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**. For the design and the security model,
see **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.
