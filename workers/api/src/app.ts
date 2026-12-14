import { Hono, type Context } from 'hono';
import {
  parseSettingsPatch,
  GAME_TYPES,
  GAMES,
  type CreateRoomRequest,
  type FriendsResponse,
  type HistoryEntry,
  type JoinResponse,
  type ProgressResponse,
  type RoomInfo,
  type ApiError,
  type AuthResponse,
  type ClaimAchievementResponse,
  type AchievementTrack,
  type ShopResponse,
  type WalletResponse,
  type CoinPromo,
  type DetailedStats,
  PREMIUM_PLANS,
  coinPack,
  REF_PARAM,
  type GameType,
  type LeaderboardResponse,
  type MeResponse,
} from '@card-arena/shared-types';
import { configProblems, type Env, type RateLimit } from './env';
import { InitDataError, verifyInitData } from './telegram-auth';
import { issueSession, verifySession, type SessionClaims } from './session';
import { DbError, rpc } from './supabase';
import { MemoryRateLimiter } from './rate-limit';
import { isOnlineGameId, ONLINE_GAMES } from '@card-arena/game-engines';
import { issueTicket, verifyTicket } from './tickets';
import { createCoinInvoice, ensureWebhook, handleUpdate, sameSecret, webhookSecret } from './telegram-bot';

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
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Max-Age': '86400',
        Vary: 'Origin',
      });
    }
    await next();
    if (c.res.status === 101) return; // WebSocket upgrade: headers are immutable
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
      const reason =
        /skin_locked|unknown_skin|user_not_found|cannot_add_self|mission_not_claimable|code_taken|not_owned|premium_required|not_enough_coins|already_owned|not_for_sale|unknown_plan|daily_claimed|nothing_to_claim|season_over|already_referred|bad_code|own_code|referral_too_late/.exec(err.message)?.[0] ??
        'rule violation';
      if (reason === 'user_not_found') return fail(c, 404, 'not_found', reason);
      return fail(c, 403, 'forbidden', reason);
    }
    if (err instanceof DbError && (err.code === 'PGRST202' || err.code === '42883' || err.code === '42P01')) {
      // A function/table the code expects does not exist: the database migration was not applied.
      console.error('db schema missing', err.code, err.message);
      const file = /detailed_stats|enter_referral|coin_promo|season|card_face|win_effect/.test(err.message)
        ? '0009_seasons.sql'
        : /wallet|daily|shop|buy_|achievement|referral|coins|premium|cosmetic_status/.test(err.message) ? '0006_economy.sql' : '0004_online.sql';
      return fail(c, 503, 'internal', `database migration missing: run database/migrations/${file}`);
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

    // Make sure the bot webhook (payments, /start) points here; cheap after the first call in an isolate.
    const hook = ensureWebhook(c.env, new URL(c.req.url).origin).catch((e) => console.error('webhook setup', e));
    try {
      c.executionCtx.waitUntil(hook);
    } catch {
      /* no execution context in unit tests */
    }

    const { token, expiresAt } = await issueSession(
      { sub: me.user.id, tg: u.id },
      c.env.SESSION_SECRET,
      Number(c.env.SESSION_TTL_S) || 43_200,
    );
    const startParam = verified.startParam && /^[A-Za-z0-9_-]{1,64}$/.test(verified.startParam) ? verified.startParam : null;
    // Referral link (startapp=ref_<code>): the database accepts it only for a brand-new account, once.
    const ref = startParam ? REF_PARAM.exec(startParam) : null;
    if (ref) await rpc<boolean>(c.env, 'apply_referral', { p_user_id: me.user.id, p_code: ref[1] }).catch((e) => console.error('referral', e));
    return c.json<AuthResponse>({ ...stripInternal(me), token, expiresAt, startParam });
  });

  // --- Everything below requires a valid session.
  // --- Telegram bot webhook (payments, /start). Authenticated by the secret token Telegram echoes back.
  app.post('/v1/telegram/webhook', async (c) => {
    const got = c.req.header('x-telegram-bot-api-secret-token') ?? '';
    if (!sameSecret(got, await webhookSecret(c.env))) return fail(c, 401, 'unauthorized', 'bad webhook secret');
    const update = await readJson(c, 65_536);
    try {
      await handleUpdate(c.env, update as Parameters<typeof handleUpdate>[1]);
    } catch (e) {
      // 500 makes Telegram deliver the update again: a paid order must not be lost.
      console.error('webhook', e);
      return fail(c, 500, 'internal', 'retry later');
    }
    return c.json({ ok: true });
  });

  const PUBLIC_PATHS = new Set(['/v1/health', '/v1/auth/telegram', '/v1/telegram/webhook']);
  const WS_PATH = /^\/v1\/rooms\/[A-Z0-9]{6}\/ws$/;
  app.use('/v1/*', async (c, next) => {
    if (PUBLIC_PATHS.has(c.req.path) || WS_PATH.test(c.req.path)) return next();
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

  // ------------------------------------------------------------------ rooms
  const CODE = /^[A-Z0-9]{6}$/;
  const roomStub = (c: AppCtx, code: string) => c.env.ROOMS!.get(c.env.ROOMS!.idFromName(code));
  const needRooms = (c: AppCtx) => (!c.env.ROOMS || !c.env.MATCHMAKER ? fail(c, 503, 'internal', 'game server not configured') : null);

  app.post('/v1/rooms', async (c) => {
    const missing = needRooms(c);
    if (missing) return missing;
    const body = (await readJson(c, 4096)) as Partial<CreateRoomRequest>;
    const opts = validateRoomOptions(body);
    if (typeof opts === 'string') return fail(c, 400, 'bad_request', opts);
    const { createRoom } = await import('./game-room');
    const code = await createRoom(c.env, { ...opts, visibility: 'private', hostId: c.get('session').sub });
    return c.json({ code });
  });

  app.post('/v1/match', async (c) => {
    const missing = needRooms(c);
    if (missing) return missing;
    const body = (await readJson(c, 4096)) as Partial<CreateRoomRequest>;
    const opts = validateRoomOptions({ ...body, turnSeconds: 30 });
    if (typeof opts === 'string') return fail(c, 400, 'bad_request', opts);
    const queue = `${opts.game}:${opts.variant}:${opts.maxPlayers}:${JSON.stringify(opts.rules)}`;
    const res = await c.env.MATCHMAKER!.get(c.env.MATCHMAKER!.idFromName(queue)).fetch('https://mm/match', {
      method: 'POST',
      body: JSON.stringify({ create: opts }),
    });
    if (!res.ok) return fail(c, 503, 'internal', 'matchmaking unavailable');
    return c.json(await res.json());
  });

  app.get('/v1/rooms/:code', async (c) => {
    const code = c.req.param('code');
    if (!CODE.test(code)) return fail(c, 400, 'bad_request', 'invalid code');
    const missing = needRooms(c);
    if (missing) return missing;
    const res = await roomStub(c, code).fetch('https://room/info');
    if (!res.ok) return fail(c, 404, 'not_found', 'room not found');
    return c.json(await res.json());
  });

  app.post('/v1/rooms/:code/join', async (c) => {
    const code = c.req.param('code');
    if (!CODE.test(code)) return fail(c, 400, 'bad_request', 'invalid code');
    const missing = needRooms(c);
    if (missing) return missing;
    const infoRes = await roomStub(c, code).fetch('https://room/info');
    if (!infoRes.ok) return fail(c, 404, 'not_found', 'room not found');
    const info = (await infoRes.json()) as RoomInfo;
    const card = await rpc<{ firstName: string; photoUrl: string | null; level: number; rating: number; isBanned: boolean; premium?: boolean; frame?: string; title?: string; win?: string; felt?: string | null } | null>(
      c.env, 'get_player_card', { p_user_id: c.get('session').sub, p_game: info.game },
    );
    if (!card || card.isBanned) return fail(c, 403, 'forbidden', 'account suspended');
    const ticket = await issueTicket(
      {
        sub: c.get('session').sub, room: code, name: card.firstName.slice(0, 32), photo: card.photoUrl, level: card.level, rating: card.rating,
        premium: card.premium === true, frame: card.frame ?? 'none', title: card.title ?? 'none',
        win: card.win ?? 'win-confetti', felt: card.premium === true ? (card.felt ?? null) : null,
      },
      c.env.SESSION_SECRET,
    );
    const url = new URL(c.req.url);
    const wsUrl = `${url.protocol === 'https:' ? 'wss' : 'ws'}://${url.host}/v1/rooms/${code}/ws`;
    return c.json<JoinResponse>({ code, ticket, wsUrl });
  });

  app.get('/v1/rooms/:code/ws', async (c) => {
    const code = c.req.param('code');
    if (c.req.header('upgrade') !== 'websocket') return fail(c, 400, 'bad_request', 'expected websocket');
    const origin = c.req.header('origin');
    const allowed = c.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());
    if (origin && !allowed.includes(origin)) return fail(c, 403, 'forbidden', 'origin not allowed');
    const missing = needRooms(c);
    if (missing) return missing;
    let t;
    try {
      t = await verifyTicket(c.req.query('ticket') ?? '', c.env.SESSION_SECRET);
    } catch {
      return fail(c, 401, 'unauthorized', 'invalid ticket');
    }
    if (t.room !== code) return fail(c, 401, 'unauthorized', 'ticket for another room');
    const fwd = new Request('https://room/ws', c.req.raw);
    // Header values must be ASCII: names are often Cyrillic, so the JSON is percent-encoded.
    fwd.headers.set('x-player', encodeURIComponent(JSON.stringify({
      id: t.sub, name: t.name, photo: t.photo, level: t.level, rating: t.rating, premium: t.premium, frame: t.frame, title: t.title, win: t.win, felt: t.felt,
    })));
    return roomStub(c, code).fetch(fwd);
  });

  app.post('/v1/rooms/:code/invite', async (c) => {
    const code = c.req.param('code');
    if (!CODE.test(code)) return fail(c, 400, 'bad_request', 'invalid code');
    const missing = needRooms(c);
    if (missing) return missing;
    const friendId = ((await readJson(c, 1024)) as { friendId?: unknown }).friendId;
    if (typeof friendId !== 'string' || !/^[0-9a-f-]{36}$/i.test(friendId)) return fail(c, 400, 'bad_request', 'friendId required');
    const me = c.get('session').sub;
    const tgId = await rpc<number | null>(c.env, 'friend_telegram_id', { p_user_id: me, p_friend: friendId });
    if (!tgId) return fail(c, 403, 'forbidden', 'not your friend');
    const infoRes = await roomStub(c, code).fetch('https://room/info');
    if (!infoRes.ok) return fail(c, 404, 'not_found', 'room not found');
    const info = (await infoRes.json()) as RoomInfo;
    const meCard = await rpc<{ firstName: string } | null>(c.env, 'get_player_card', { p_user_id: me, p_game: info.game });
    const title = GAMES.find((g) => g.id === info.game)?.title ?? 'карты';
    const link = `https://t.me/${c.env.BOT_USERNAME ?? 'cardoyinbot'}/${c.env.MINIAPP_SHORT_NAME ?? 'play'}?startapp=room_${code}`;
    const res = await fetch(`https://api.telegram.org/bot${c.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: tgId,
        text: `🃏 ${escapeHtml(meCard?.firstName ?? 'Друг')} зовёт вас сыграть в «${title}».\nКомната: <b>${code}</b>`,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: 'Играть', url: link }]] },
      }),
    }).catch(() => null);
    // 403 from Telegram = the friend has not started the bot yet; the client then offers the share link.
    return c.json({ sent: Boolean(res?.ok) });
  });

  // ------------------------------------------------------------------ friends, history, progress
  const UUID = /^[0-9a-f-]{36}$/i;
  app.get('/v1/friends', async (c) => c.json(await rpc<FriendsResponse>(c.env, 'get_friends', { p_user_id: c.get('session').sub })));
  app.post('/v1/friends', async (c) => {
    const body = (await readJson(c, 1024)) as { username?: unknown; userId?: unknown };
    const username = typeof body.username === 'string' && /^@?[A-Za-z0-9_]{3,32}$/.test(body.username) ? body.username : null;
    const userId = typeof body.userId === 'string' && UUID.test(body.userId) ? body.userId : null;
    if (!username && !userId) return fail(c, 400, 'bad_request', 'username or userId required');
    return c.json(await rpc<FriendsResponse>(c.env, 'friend_request', { p_user_id: c.get('session').sub, p_username: username, p_target: userId }));
  });
  app.post('/v1/friends/:id/:decision', async (c) => {
    const id = c.req.param('id');
    const decision = c.req.param('decision');
    if (!UUID.test(id) || (decision !== 'accept' && decision !== 'decline')) return fail(c, 400, 'bad_request', 'invalid request');
    return c.json(await rpc<FriendsResponse>(c.env, 'friend_respond', { p_user_id: c.get('session').sub, p_other: id, p_accept: decision === 'accept' }));
  });
  app.delete('/v1/friends/:id', async (c) => {
    const id = c.req.param('id');
    if (!UUID.test(id)) return fail(c, 400, 'bad_request', 'invalid id');
    return c.json(await rpc<FriendsResponse>(c.env, 'friend_remove', { p_user_id: c.get('session').sub, p_other: id }));
  });
  app.get('/v1/me/history', async (c) => c.json(await rpc<HistoryEntry[]>(c.env, 'get_history', { p_user_id: c.get('session').sub, p_limit: 30 })));
  app.get('/v1/me/progress', async (c) => c.json(await rpc<ProgressResponse>(c.env, 'get_progress', { p_user_id: c.get('session').sub })));
  app.post('/v1/me/missions/:id/claim', async (c) => {
    const id = c.req.param('id');
    if (!/^[a-z0-9_]{2,48}$/.test(id)) return fail(c, 400, 'bad_request', 'invalid mission');
    return c.json(await rpc<ProgressResponse>(c.env, 'claim_mission', { p_user_id: c.get('session').sub, p_mission: id }));
  });

  // ------------------------------------------------------------------ CardCoin, shop, premium, achievements
  // Every amount is decided by the database; the client only says what it wants to claim or buy.
  app.get('/v1/me/wallet', async (c) => c.json(await rpc<WalletResponse>(c.env, 'get_wallet', { p_user_id: c.get('session').sub })));
  app.post('/v1/me/daily', async (c) => c.json(await rpc<WalletResponse>(c.env, 'claim_daily', { p_user_id: c.get('session').sub })));
  // A friend who opened the app without the invite link types the inviter's code.
  app.post('/v1/me/referral', async (c) => {
    const code = ((await readJson(c, 256)) as { code?: unknown }).code;
    if (typeof code !== 'string' || !/^[0-9a-f]{10}$/i.test(code.trim())) return fail(c, 400, 'bad_request', 'invalid code');
    return c.json(await rpc<WalletResponse>(c.env, 'enter_referral_code', { p_user_id: c.get('session').sub, p_code: code.trim().toLowerCase() }));
  });
  // Premium: detailed statistics.
  app.get('/v1/me/stats', async (c) => c.json(await rpc<DetailedStats>(c.env, 'get_detailed_stats', { p_user_id: c.get('session').sub })));
  app.get('/v1/me/achievements', async (c) =>
    c.json(await rpc<AchievementTrack[]>(c.env, 'get_achievements', { p_user_id: c.get('session').sub })));
  app.post('/v1/me/achievements/:id/claim', async (c) => {
    const id = c.req.param('id');
    if (!/^[a-z0-9_]{2,48}$/.test(id)) return fail(c, 400, 'bad_request', 'invalid achievement');
    return c.json(await rpc<ClaimAchievementResponse>(c.env, 'claim_achievement', { p_user_id: c.get('session').sub, p_track: id }));
  });
  app.get('/v1/shop', async (c) => c.json(await rpc<ShopResponse>(c.env, 'get_shop', { p_user_id: c.get('session').sub })));
  app.post('/v1/shop/buy', async (c) => {
    const item = ((await readJson(c, 512)) as { itemId?: unknown }).itemId;
    if (typeof item !== 'string' || !/^[a-z0-9-]{2,48}$/.test(item)) return fail(c, 400, 'bad_request', 'itemId required');
    return c.json(await rpc<ShopResponse>(c.env, 'buy_item', { p_user_id: c.get('session').sub, p_item: item }));
  });
  app.post('/v1/shop/premium', async (c) => {
    const plan = ((await readJson(c, 512)) as { plan?: unknown }).plan;
    if (!PREMIUM_PLANS.some((p) => p.id === plan)) return fail(c, 400, 'bad_request', 'invalid plan');
    return c.json(await rpc<ShopResponse>(c.env, 'buy_premium', { p_user_id: c.get('session').sub, p_plan: plan }));
  });

  // CardCoin for Telegram Stars: the Worker makes the invoice; coins arrive only via the payment webhook.
  app.post('/v1/shop/coins', async (c) => {
    const pack = coinPack(((await readJson(c, 512)) as { pack?: unknown }).pack);
    if (!pack) return fail(c, 400, 'bad_request', 'invalid pack');
    try {
      await ensureWebhook(c.env, new URL(c.req.url).origin);
      const promo = await rpc<CoinPromo | null>(c.env, 'get_coin_promo', {}).catch(() => null);
      return c.json({ url: await createCoinInvoice(c.env, c.get('session').sub, pack.id, promo) });
    } catch (e) {
      console.error('invoice', e);
      return fail(c, 503, 'internal', 'payments unavailable');
    }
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

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
}

type RoomOptions = { game: GameType; variant: string; maxPlayers: number; turnSeconds: number; rules: Record<string, unknown> };

/** Validates room settings against the engine catalogue; unknown rule keys are dropped. */
export function validateRoomOptions(b: Partial<CreateRoomRequest>): RoomOptions | string {
  if (!isOnlineGameId(b.game)) return 'invalid game';
  const g = ONLINE_GAMES[b.game];
  const variant = typeof b.variant === 'string' && g.variants.includes(b.variant) ? b.variant : g.variants[0]!;
  const maxPlayers = Number(b.maxPlayers);
  if (!Number.isInteger(maxPlayers) || maxPlayers < g.minPlayers || maxPlayers > g.maxPlayers) return 'invalid player count';
  if (g.playerCounts && !g.playerCounts.includes(maxPlayers)) return 'invalid player count';
  const turnSeconds = b.turnSeconds === 15 || b.turnSeconds === 60 ? b.turnSeconds : 30;
  return { game: b.game, variant, maxPlayers, turnSeconds, rules: g.sanitizeRules(variant, b.rules ?? {}) };
}
