import { Hono, type Context } from 'hono';
import {
  parseSettingsPatch,
  GAME_TYPES,
  type ApiError,
  type AuthResponse,
  type GameType,
  type LeaderboardResponse,
  type MeResponse,
} from '@card-arena/shared-types';
import { configProblems, type Env, type RateLimit } from './env';
import { InitDataError, verifyInitData } from './telegram-auth';
import { issueSession, verifySession, type SessionClaims } from './session';
import { DbError, rpc } from './supabase';
import { MemoryRateLimiter } from './rate-limit';

type Vars = { session: SessionClaims };
type AppCtx = Context<{ Bindings: Env; Variables: Vars }>;

const fallbackLimiter = new MemoryRateLimiter(60, 60_000);
const fallbackAuthLimiter = new MemoryRateLimiter(10, 60_000);

function fail(c: AppCtx, status: 400 | 401 | 403 | 404 | 413 | 429 | 500 | 503, code: ApiError['code'], error: string) {
  return c.json<ApiError>({ error, code }, status);
}

function clientIp(c: AppCtx): string {
  return c.req.header('cf-connecting-ip') ?? 'unknown';
}

async function limited(limiter: RateLimit | undefined, fallback: RateLimit, key: string): Promise<boolean> {
  const { success } = await (limiter ?? fallback).limit({ key });
  return !success;
}

/** Read a small JSON body; reject oversized payloads before parsing. */
async function readJson(c: AppCtx, maxBytes = 16_384): Promise<unknown> {
  const len = Number(c.req.header('content-length') ?? '0');
  if (len > maxBytes) throw new RangeError('payload too large');
  const text = await c.req.text();
  if (text.length > maxBytes) throw new RangeError('payload too large');
  return JSON.parse(text);
}

type MeRow = MeResponse & { user: MeResponse['user'] & { isBanned?: boolean } };

function stripInternal(me: MeRow): MeResponse {
  const { isBanned: _ignored, ...user } = me.user;
  return { ...me, user };
}

export function createApp() {
  const app = new Hono<{ Bindings: Env; Variables: Vars }>();

  // --- CORS: explicit allow-list, no wildcard.
  app.use('*', async (c, next) => {
    const origin = c.req.header('origin');
    const allowed = c.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
    const ok = origin !== undefined && allowed.includes(origin);
    if (c.req.method === 'OPTIONS') {
      if (!ok) return c.body(null, 403);
      return c.body(null, 204, {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Max-Age': '86400',
        Vary: 'Origin',
      });
    }
    await next();
    if (ok) {
      c.res.headers.set('Access-Control-Allow-Origin', origin);
      c.res.headers.append('Vary', 'Origin');
    }
    c.res.headers.set('X-Content-Type-Options', 'nosniff');
    c.res.headers.set('Cache-Control', c.res.headers.get('Cache-Control') ?? 'no-store');
  });

  app.onError((err, c) => {
    if (err instanceof RangeError) return fail(c, 413, 'bad_request', 'payload too large');
    if (err instanceof SyntaxError) return fail(c, 400, 'bad_request', 'invalid JSON');
    if (err instanceof DbError && err.code === 'P0001') {
      // Business-rule violations raised by SQL functions (e.g. skin_locked).
      const reason = /skin_locked|unknown_skin/.exec(err.message)?.[0] ?? 'rule violation';
      return fail(c, 403, 'forbidden', reason);
    }
    if (err instanceof DbError) {
      console.error('db error', err.status, err.code, err.message);
      return fail(c, 503, 'internal', 'database unavailable');
    }
    console.error('unhandled', err);
    return fail(c, 500, 'internal', 'internal error');
  });

  app.get('/v1/health', (c) => {
    const problems = configProblems(c.env);
    // Report only the NAMES of missing/malformed settings; never echo values.
    return c.json(
      { ok: problems.length === 0, service: 'card-arena-api', configured: problems.length === 0, problems },
      problems.length ? 503 : 200,
    );
  });

  // --- Auth: verify Telegram initData (never initDataUnsafe), upsert user, issue session.
  app.post('/v1/auth/telegram', async (c) => {
    if (await limited(c.env.AUTH_RATE_LIMITER, fallbackAuthLimiter, `auth:${clientIp(c)}`)) {
      return fail(c, 429, 'rate_limited', 'too many login attempts');
    }
    const body = await readJson(c);
    const initData = (body as { initData?: unknown })?.initData;
    if (typeof initData !== 'string') return fail(c, 400, 'bad_request', 'initData required');

    let verified;
    try {
      verified = await verifyInitData(initData, c.env.TELEGRAM_BOT_TOKEN, {
        maxAgeSeconds: Number(c.env.INIT_DATA_MAX_AGE_S) || 86_400,
      });
    } catch (e) {
      if (e instanceof InitDataError) return fail(c, 401, 'unauthorized', `invalid initData (${e.reason})`);
      throw e;
    }

    const u = verified.user;
    const photo = typeof u.photo_url === 'string' && u.photo_url.startsWith('https://') && u.photo_url.length < 512 ? u.photo_url : null;
    const me = await rpc<MeRow>(c.env, 'upsert_telegram_user', {
      p_telegram_id: u.id,
      p_first_name: u.first_name.slice(0, 128),
      p_last_name: u.last_name?.slice(0, 128) ?? null,
      p_username: u.username?.slice(0, 64) ?? null,
      p_photo_url: photo,
      p_language_code: u.language_code?.slice(0, 16) ?? null,
      p_is_premium: u.is_premium === true,
    });
    if (me.user.isBanned) return fail(c, 403, 'forbidden', 'account suspended');

    const { token, expiresAt } = await issueSession(
      { sub: me.user.id, tg: u.id },
      c.env.SESSION_SECRET,
      Number(c.env.SESSION_TTL_S) || 43_200,
    );
    const startParam = verified.startParam && /^[A-Za-z0-9_-]{1,64}$/.test(verified.startParam) ? verified.startParam : null;
    return c.json<AuthResponse>({ ...stripInternal(me), token, expiresAt, startParam });
  });

  // --- Everything below requires a valid session.
  const PUBLIC_PATHS = new Set(['/v1/health', '/v1/auth/telegram']);
  app.use('/v1/*', async (c, next) => {
    if (PUBLIC_PATHS.has(c.req.path)) return next();
    return requireSession(c, next);
  });

  app.get('/v1/me', async (c) => {
    const me = await rpc<MeRow | null>(c.env, 'get_me', { p_user_id: c.get('session').sub });
    if (!me) return fail(c, 404, 'not_found', 'user not found');
    if (me.user.isBanned) return fail(c, 403, 'forbidden', 'account suspended');
    return c.json<MeResponse>(stripInternal(me));
  });

  app.patch('/v1/me/settings', async (c) => {
    const parsed = parseSettingsPatch(await readJson(c, 2048));
    if (!parsed.ok) return fail(c, 400, 'bad_request', parsed.error);
    const me = await rpc<MeRow>(c.env, 'update_user_settings', {
      p_user_id: c.get('session').sub,
      p_patch: parsed.value,
    });
    return c.json<MeResponse>(stripInternal(me));
  });

  app.get('/v1/leaderboard', async (c) => {
    const game = (c.req.query('game') ?? 'durak') as GameType;
    const period = c.req.query('period') ?? 'all';
    if (!GAME_TYPES.includes(game)) return fail(c, 400, 'bad_request', 'invalid game');
    if (period !== 'all' && period !== 'weekly') return fail(c, 400, 'bad_request', 'invalid period');
    const data = await rpc<LeaderboardResponse>(c.env, 'get_leaderboard', {
      p_game_type: game,
      p_period: period,
      p_user_id: c.get('session').sub,
      p_limit: 50,
    });
    return c.json(data, 200, { 'Cache-Control': 'private, max-age=30' });
  });

  app.notFound((c) => fail(c, 404, 'not_found', 'route not found'));
  return app;
}

async function requireSession(c: AppCtx, next: () => Promise<void>) {
  const auth = c.req.header('authorization');
  const token = auth?.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return fail(c, 401, 'unauthorized', 'missing session');
  let session: SessionClaims;
  try {
    session = await verifySession(token, c.env.SESSION_SECRET);
  } catch {
    return fail(c, 401, 'unauthorized', 'invalid or expired session');
  }
  if (await limited(c.env.RATE_LIMITER, fallbackLimiter, `u:${session.sub}`)) {
    return fail(c, 429, 'rate_limited', 'slow down');
  }
  c.set('session', session);
  await next();
}
