/**
 * LOCAL DEVELOPMENT ONLY — a tiny stand-in for Supabase's PostgREST `/rest/v1/rpc/<fn>` endpoint,
 * backed by any Postgres where the migrations were applied (see scripts/test-migrations.sh).
 * Lets you run the API Worker with `wrangler dev` without a Supabase project.
 *
 *   DATABASE_URL=postgres://postgres:postgres@localhost:5432/card_arena_dev \
 *   DEV_SERVICE_KEY=dev-service-key pnpm tsx scripts/dev-postgrest.ts
 *
 * Then in workers/api/.dev.vars: SUPABASE_URL=http://localhost:54321, SUPABASE_SERVICE_ROLE_KEY=dev-service-key
 */
import { createServer } from 'node:http';
import pg from 'pg';

const ALLOWED: Record<string, string[]> = {
  upsert_telegram_user: ['p_telegram_id', 'p_first_name', 'p_last_name', 'p_username', 'p_photo_url', 'p_language_code', 'p_is_premium'],
  get_me: ['p_user_id'],
  update_user_settings: ['p_user_id', 'p_patch'],
  get_leaderboard: ['p_game_type', 'p_period', 'p_user_id', 'p_limit'],
  create_room: ['p_owner', 'p_code', 'p_game', 'p_variant', 'p_visibility', 'p_max', 'p_rules'],
  set_room_status: ['p_room_id', 'p_status'],
  record_game_result: ['p_room_id', 'p_payload'],
  get_history: ['p_user_id', 'p_limit'],
  get_progress: ['p_user_id'],
  claim_mission: ['p_user_id', 'p_mission'],
  get_friends: ['p_user_id'],
  friend_request: ['p_user_id', 'p_username', 'p_target'],
  friend_respond: ['p_user_id', 'p_other', 'p_accept'],
  friend_remove: ['p_user_id', 'p_other'],
  friend_telegram_id: ['p_user_id', 'p_friend'],
  get_player_card: ['p_user_id', 'p_game'],
  get_wallet: ['p_user_id'],
  claim_daily: ['p_user_id'],
  apply_referral: ['p_user_id', 'p_code'],
  get_shop: ['p_user_id'],
  buy_item: ['p_user_id', 'p_item'],
  buy_premium: ['p_user_id', 'p_plan'],
  get_achievements: ['p_user_id'],
  claim_achievement: ['p_user_id', 'p_track'],
  credit_star_purchase: ['p_user_id', 'p_telegram_id', 'p_pack', 'p_stars', 'p_charge_id', 'p_promo'],
  enter_referral_code: ['p_user_id', 'p_code'],
  get_detailed_stats: ['p_user_id'],
  get_coin_promo: [],
  refund_star_purchase: ['p_charge_id'],
};

const key = process.env.DEV_SERVICE_KEY ?? 'dev-service-key';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const port = Number(process.env.PORT ?? 54321);

createServer(async (req, res) => {
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  const m = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(req.url ?? '');
  if (req.method !== 'POST' || !m) return send(404, { message: 'not found' });
  if (req.headers.authorization !== `Bearer ${key}`) return send(401, { message: 'bad key' });
  const fn = m[1]!;
  const params = ALLOWED[fn];
  if (!params) return send(404, { message: `unknown function ${fn}` });
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const args = JSON.parse(raw || '{}') as Record<string, unknown>;
  const names = params.filter((p) => p in args);
  const sql = `select public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as r`;
  try {
    const values = names.map((n) => (typeof args[n] === 'object' && args[n] !== null ? JSON.stringify(args[n]) : args[n]));
    const { rows } = await pool.query(sql, values);
    send(200, rows[0]?.r ?? null);
  } catch (e) {
    const err = e as { code?: string; message: string };
    send(400, { code: err.code, message: err.message });
  }
}).listen(port, () => console.log(`dev PostgREST shim on http://localhost:${port}`));
