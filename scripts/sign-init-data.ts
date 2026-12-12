/**
 * Generates a correctly signed Telegram initData string for LOCAL development,
 * so the Mini App can be opened in a normal browser against `wrangler dev`.
 *
 *   TELEGRAM_BOT_TOKEN=123:abc pnpm sign-init-data --id 42 --name Alice [--start room_ABC123]
 *
 * Put the output in apps/miniapp/.env.local as VITE_DEV_INIT_DATA=... (dev builds only).
 * It is signed with YOUR bot token, so it is only valid for your own backend.
 */
import { signInitData } from '../workers/api/src/telegram-auth';

const args = process.argv.slice(2);
const arg = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) {
  console.error('TELEGRAM_BOT_TOKEN env var is required');
  process.exit(1);
}

const params = new URLSearchParams();
params.set('query_id', `dev-${Date.now()}`);
params.set(
  'user',
  JSON.stringify({
    id: Number(arg('id', '100000001')),
    first_name: arg('name', 'Dev'),
    username: arg('username', 'dev_player'),
    language_code: 'ru',
  }),
);
params.set('auth_date', String(Math.floor(Date.now() / 1000)));
const start = arg('start');
if (start) params.set('start_param', start);
params.set('hash', await signInitData(params, token));
console.log(params.toString());
