# Architecture

```
 Telegram client ──(WebView)──► Mini App (Cloudflare Pages, static)
        │                          │  HTTPS JSON                │  WebSocket (Phase 2)
        │                          ▼                            ▼
        │                 API Worker (Hono)            Game-server Worker
        │                 /v1/auth/telegram            1 Durable Object per room
        │                 /v1/me, /v1/me/settings      authoritative state, timers
        │                 /v1/leaderboard                     │
        │                          │ service_role RPC          │ final results only
        │                          ▼                            ▼
        │                       Supabase PostgreSQL (RLS on every table)
        ▼
 Bot Worker (/webhook, /internal/notify) ──► Telegram Bot API
```

## Authentication flow

1. Telegram opens the Mini App and injects `Telegram.WebApp.initData`, a query string signed with
   the bot token.
2. The app POSTs the **raw `initData` string** to `/v1/auth/telegram`. `initDataUnsafe` is never sent
   or trusted.
3. The Worker (`workers/api/src/telegram-auth.ts`):
   - computes `secret = HMAC_SHA256("WebAppData", bot_token)` and
     `HMAC_SHA256(secret, data_check_string)`, then compares to `hash` in **constant time**;
   - rejects duplicate keys (they make the data-check-string ambiguous), oversized input, a missing or
     malformed `user`, `auth_date` in the future, and data older than `INIT_DATA_MAX_AGE_S` (24 h);
   - is limited to 10 attempts per minute per IP.
4. It calls `upsert_telegram_user(...)`, one RPC that creates or refreshes the user, ensures the settings
   and per-game statistics rows exist, and returns the profile. Banned users get 403.
5. It issues a 12 h **HS256 session JWT** (`iss=card-arena`, `aud=card-arena-client`, `sub=users.id`,
   `tg=<telegram id>`). The game server will verify the same token on WebSocket connect.
6. On a 401 mid-session the client logs in again with the still-available initData, so the user never
   sees a login screen.

`start_param` (deep links like `room_ABC123`) is taken from the **signed** initData. It is only used
for navigation; access to a room is always checked server-side.

## Data model (database/migrations)

| Table | Purpose |
|---|---|
| `users` | Telegram identity, XP, level (kept in sync by trigger from XP), ban flag |
| `user_settings` | theme, sound, haptics, notifications, card skin, 4-colour suits |
| `user_statistics` | per user × game: played/wins/losses/draws, rating, streaks |
| `friends` | requester → addressee with `pending/accepted/blocked`; self-friendship blocked by CHECK |
| `user_reports` | block/report pipeline (Phase 4) |
| `game_rooms` | room metadata only: 6-char code (unique among live rooms), rules JSON, visibility |
| `game_history` + `game_history_players` | **final** result per game and per seat; no move logs |
| `leaderboard` | weekly points per ISO week × game; all-time board reads `user_statistics.rating` |
| `achievements`, `user_achievements` | catalogue + progress |
| `daily_missions`, `user_daily_missions` | catalogue + per-day progress/claim |
| `cosmetic_items`, `user_cosmetics` | earned-only cosmetics; unlock rules in JSON |
| `tournaments`, `tournament_players` | XP/cosmetic prizes only |

Live game events stay in the Durable Object's memory and storage and are discarded when the room ends.
Only the summary is persisted.

### Access control

- The browser never talks to Supabase and holds no Supabase key.
- The Worker uses the `service_role` key and calls only **SECURITY DEFINER RPC functions**. Their
  `EXECUTE` permission is revoked from `PUBLIC` and granted to `service_role` only.
- RLS is enabled on every table as defence in depth: `anon` has no access at all, and `authenticated`
  (if a Supabase JWT is ever issued with `sub = users.id`) can read only its own private rows and public
  profile/leaderboard data, and can write nothing. `pnpm db:test` asserts all of this.
- Business rules live next to the data. For example, `update_user_settings` refuses a card skin whose
  `cosmetic_items.unlock_rule.level` is above the user's level, and the API maps that to 403. The client
  greys out locked skins, but it is never the authority.

## Security checklist (Phase 1 status)

| Requirement | Where |
|---|---|
| initData HMAC verification, never `initDataUnsafe` | `workers/api/src/telegram-auth.ts`, tests in `tests/unit/telegram-auth.test.ts` |
| Secrets only as Worker secrets; frontend env is public-only | `wrangler.toml` comments, `.env.example`, `.gitignore` |
| Input validation (strict, unknown keys rejected, body size caps) | `parseSettingsPatch`, `readJson` |
| Rate limiting | Workers Rate Limiting bindings + in-memory fallback |
| CORS allow-list, no wildcard | `app.ts` middleware |
| CSP and security headers on the Mini App | `apps/miniapp/public/_headers` |
| Bot webhook authenticity | `X-Telegram-Bot-Api-Secret-Token`, constant-time compare |
| Server-authoritative gameplay, duplicate-move protection, reconnection tokens | Phase 2 (design in `workers/game-server/README.md`) |

## Frontend

- `src/lib/telegram.ts` is a typed wrapper over the official SDK. It calls `ready()` and `expand()`,
  disables vertical swipes, sets header, background and bottom-bar colours per theme, wires the native
  BackButton to the router, uses HapticFeedback, reads safe-area insets (Bot API 8.0+), and feature-detects
  every call by version for older iOS and Android clients.
- Themes: CSS custom properties switched by `data-theme`. **Dark = black + gold**, **light = white + blue**.
  "Auto" follows Telegram's `colorScheme` live through the `themeChanged` event.
- The first load ships only Home. Every other screen is a lazy chunk (about 1–6 KB gzipped each).
  Card art is CSS and Unicode, with no images. UI sounds are synthesised with WebAudio, so there are no
  audio downloads.
- Framer Motion handles page transitions, the dealt card fan, shared-layout nav indicators and the
  segmented controls. `MotionConfig reducedMotion="user"` respects the OS setting.
