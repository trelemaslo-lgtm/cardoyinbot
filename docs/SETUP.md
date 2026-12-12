# Local development

Requirements: Node 20+ (22 recommended), pnpm 10, and PostgreSQL 15+ for the local database
(or use a free Supabase project instead).

```bash
pnpm install
```

## 1. Database

### Option A — local Postgres (no Supabase account)

```bash
createdb card_arena_dev
for f in database/migrations/*.sql database/policies/*.sql; do
  psql -d card_arena_dev -v ON_ERROR_STOP=1 -f "$f"
done
```

On plain Postgres, create the Supabase role names once before running the files above
(Supabase already has them):

```sql
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
```

Then start the PostgREST stand-in, which exposes the same `/rest/v1/rpc/*` endpoints the Worker calls:

```bash
DATABASE_URL=postgres://postgres:postgres@localhost:5432/card_arena_dev pnpm dev:db-shim
# → http://localhost:54321, service key "dev-service-key"
```

### Option B — a Supabase project

Apply the same files in the Supabase SQL editor or with `psql` against the project's connection string
(see DEPLOYMENT.md, step 2). Use the project URL and the **service_role** key in `.dev.vars`.

### Verify migrations

```bash
pnpm db:test   # throwaway database; schema, functions, constraints, RLS, seed idempotency
```

Without `DATABASE_URL` it creates a database through the local `postgres` OS user; with `DATABASE_URL=…` (as in CI) it uses that database, which should be empty.

## 2. API Worker

```bash
cp workers/api/.dev.vars.example workers/api/.dev.vars
# fill in TELEGRAM_BOT_TOKEN, SESSION_SECRET (openssl rand -base64 48), SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
# for option A: SUPABASE_URL=http://localhost:54321  SUPABASE_SERVICE_ROLE_KEY=dev-service-key
pnpm dev:api   # http://localhost:8787 — check http://localhost:8787/v1/health
```

## 3. Mini App

A real Mini App receives signed `initData` from Telegram. To open the app in a normal browser,
generate correctly signed initData with **your own bot token**:

```bash
TELEGRAM_BOT_TOKEN=<same token as .dev.vars> pnpm sign-init-data --id 100000001 --name Alice
# optional: --start room_ABC123  (simulates an invite deep link)
```

```bash
cp apps/miniapp/.env.example apps/miniapp/.env.local
# VITE_API_URL=http://localhost:8787
# VITE_DEV_INIT_DATA=<output of the command above>   (only read in dev builds; expires after 24h)
pnpm dev:app   # http://localhost:5173
```

`VITE_DEV_INIT_DATA` is ignored by production builds (`import.meta.env.DEV` guard). The login rate limit
is 10 attempts per minute per IP, so many full page reloads in a row will briefly return 429.

### Testing inside Telegram

Telegram requires HTTPS for Mini Apps. Either deploy a preview to Cloudflare Pages
(`pnpm --filter @card-arena/miniapp build && npx wrangler pages deploy apps/miniapp/dist`), or expose
Vite with a tunnel (`cloudflared tunnel --url http://localhost:5173`). Then point the bot's Mini App URL
at it in @BotFather, and add that origin to `ALLOWED_ORIGINS`.

## 4. Bot (optional locally)

```bash
cp apps/telegram-bot/.dev.vars.example apps/telegram-bot/.dev.vars
pnpm dev:bot   # http://localhost:8788
```

Telegram can only deliver webhooks to a public HTTPS URL, so the bot is easiest to test once deployed.

## Tests

| Command | What it covers |
|---|---|
| `pnpm test` | `tests/unit`: initData HMAC (cross-checked against `node:crypto`), tampering, expiry, duplicate keys; JWT sessions; settings validation; XP curve. `tests/integration`: the full Hono app with Supabase stubbed: login → me → settings → leaderboard, forged initData, bans, CORS, payload limits, rate limits |
| `pnpm db:test` | every migration and policy on real Postgres, plus assertions for functions, triggers, constraints, locked cosmetics, and RLS as `authenticated` / `anon` / `service_role` |
| `pnpm typecheck` | all packages |
