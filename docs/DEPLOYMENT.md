# Production deployment (free tiers)

Order: bot → database → API Worker → Mini App → bot Worker + webhook. You need accounts on
**Telegram**, **Supabase** (free), **Cloudflare** (free) and **GitHub**.

## 1. Create the bot and the Mini App (Telegram)

1. In **@BotFather**: `/newbot` → note the **bot token** and the username (this project: `cardoyinbot`).
2. `/newapp` → choose the bot, set a title and photo, and set the Web App URL to your Pages URL from
   step 4 (you can edit it later with `/myapps`). Choose a **short name**, e.g. `play`.
   The app is then reachable at `https://t.me/<bot>/<short_name>`; invite links add `?startapp=room_ABC123`.
3. Optional: `/setmenubutton` → Web App button with the same URL.
4. `/setcommands`:
   ```
   start - Открыть CARD ARENA
   invite - Пригласить друзей
   help - Помощь
   ```

Treat the bot token as a secret: it signs every user's `initData`. Rotate it with `/revoke` if it leaks.

## 2. Database (Supabase)

1. Create a project (free plan). Choose the region closest to your players.
2. **SQL Editor** → New query → paste the **contents** of `database/supabase_setup.sql` (all migrations + policies in one file, rebuilt by `scripts/build-supabase-setup.sh`) → Run. Equivalent: run, in order: `database/migrations/0001_init.sql`, `0002_functions.sql`,
   `0003_seed_catalog.sql`, then `database/policies/0001_rls.sql`. Or use psql:
   ```bash
   for f in database/migrations/*.sql database/policies/*.sql; do
     psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f "$f"; done
   ```
   (`SUPABASE_DB_URL` is the connection string from Project Settings → Database.)
3. Project Settings → API: copy the **Project URL** and the **service_role** key. The service_role key
   bypasses RLS. Store it only as a Worker secret; never put it in the frontend or in Git.
4. Optional hardening: in Settings → API, you may remove `public` from the exposed schemas. The Worker
   only calls RPC functions, which `0002` grants to `service_role` alone.

New migrations are added as `0005_*.sql` and so on. Never edit an applied migration. An existing project that
already ran `0001`–`0003` only needs the new file: paste `database/migrations/0004_online.sql` (rooms,
results, rating, friends, missions) into the SQL Editor and run it once.

## 3. API Worker (Cloudflare)

```bash
cd workers/api
npx wrangler login
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put SESSION_SECRET            # openssl rand -base64 48
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
```

Edit `wrangler.toml` → `ALLOWED_ORIGINS` = your Pages origin (e.g. `https://card-arena.pages.dev`,
comma-separated for several). Then:

```bash
npx wrangler deploy
curl https://card-arena-api.<your-subdomain>.workers.dev/v1/health   # {"ok":true,...}
```

`/v1/health` reports only *whether* the configuration is complete, never the values.

**Game rooms.** The same Worker hosts the `GameRoom` and `Matchmaker` Durable Objects. They are
SQLite-backed (`new_sqlite_classes` in `wrangler.toml`), which the Workers Free plan supports; the first
`wrangler deploy` applies the DO migration automatically. `BOT_USERNAME` and `MINIAPP_SHORT_NAME` in
`wrangler.toml` build the invite links (`t.me/<bot>/<app>?startapp=room_CODE`), and the bot token is used
to send room invites to friends.

**Rate limiting.** `wrangler.toml` declares two Workers Rate Limiting bindings (60 req/min per user,
10 logins/min per IP). If your account rejects the `[[ratelimits]]` blocks, remove them: the code falls
back to a per-isolate in-memory limiter, which is weaker because it is not shared across Cloudflare
locations.

## 4. Mini App (Cloudflare Pages)

Dashboard → Workers & Pages → Create → Pages → **Connect to Git** → pick the repository:

| Setting | Value |
|---|---|
| Build command | `pnpm install --frozen-lockfile && pnpm --filter @card-arena/miniapp build` |
| Build output directory | `apps/miniapp/dist` |
| Environment variables | `NODE_VERSION=22`, `VITE_API_URL=https://card-arena-api.<sub>.workers.dev`, `VITE_BOT_USERNAME=<bot>`, `VITE_MINIAPP_SHORT_NAME=play` |

Do **not** set `VITE_DEV_INIT_DATA` in Pages. Every `VITE_*` variable is public and ends up in the bundle.

`apps/miniapp/public/_headers` applies a CSP, `nosniff`, a referrer policy and immutable caching for
hashed assets. Pages serves `index.html` for unknown paths (SPA routing) because the build has no
`404.html`.

Put the resulting `https://<project>.pages.dev` into @BotFather (`/myapps` → Edit Web App URL) and into
`ALLOWED_ORIGINS` of the API Worker, then redeploy the API.

## 5. Bot Worker and webhook

```bash
cd apps/telegram-bot
# wrangler.toml: MINIAPP_URL, BOT_USERNAME, MINIAPP_SHORT_NAME
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET   # 1-256 chars of A-Z a-z 0-9 _ -
npx wrangler secret put INTERNAL_NOTIFY_SECRET    # openssl rand -hex 32
npx wrangler deploy

# Register the webhook. Telegram will send the secret in X-Telegram-Bot-Api-Secret-Token.
curl "https://api.telegram.org/bot<TOKEN>/setWebhook" \
  --data-urlencode "url=https://card-arena-bot.<sub>.workers.dev/webhook" \
  --data-urlencode "secret_token=<TELEGRAM_WEBHOOK_SECRET>" \
  --data-urlencode 'allowed_updates=["message"]'
```

Send `/start` to the bot. You should get a message with **«🃏 Играть»** and **«👥 Пригласить друзей»** buttons.

`POST /internal/notify` (Bearer `INTERNAL_NOTIFY_SECRET`) lets the game server send room invitations,
"your turn" pings and tournament notices from Phase 2 on. It is not reachable without the secret.

## 6. CI

`.github/workflows/ci.yml` runs typecheck, unit and integration tests, the migration and RLS assertions
against a Postgres 16 service, and all builds on every push and PR. Cloudflare Pages deploys the Mini App
from `main` by itself. Workers can be deployed from CI later with `cloudflare/wrangler-action` and a
scoped API token stored as a GitHub secret.

## Free-tier budget and known limits

| Service | Free allowance (check current pricing pages) | Impact on CARD ARENA |
|---|---|---|
| Cloudflare Pages | unlimited static requests, 500 builds/month | fine |
| Workers | 100k requests/day, 10 ms CPU per request | API: one login per app open plus a few reads. Fine for 100 CCU of casual play |
| Durable Objects (Phase 2) | available on the free plan (SQLite-backed), with daily request and duration caps | WebSocket messages are billed as requests (at a reduced ratio). **Must be measured in the Phase 5 load test before claiming 100 CCU** |
| Supabase | 500 MB database, limited egress, **projects pause after 7 days without activity** | Only final results are stored, so the database stays small. The pause matters for a low-traffic launch: either keep real traffic flowing, add a daily Cloudflare Cron Trigger (free) to the API Worker that runs one cheap RPC (not yet implemented, since `/v1/health` deliberately does not touch the database), or move to Supabase Pro ($25/month) once you have players |

The cheaper fallback if Supabase limits ever bind is Cloudflare D1 (SQLite, free tier) for profiles and
history. That would mean porting the RPC functions out of PL/pgSQL, so it is deliberately not the default.
