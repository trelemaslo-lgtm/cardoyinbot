import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../workers/api/src/app';
import { signInitData } from '../../workers/api/src/telegram-auth';
import type { Env } from '../../workers/api/src/env';

const BOT = '123456789:AAEhBP0av28tESTtoken_ABCDEFGHIJKLMNOP';
const UID = '3f1c2b9e-8a7d-4c6b-9e5f-1a2b3c4d5e6f';
const ORIGIN = 'https://card-arena.pages.dev';

const env: Env = {
  ENVIRONMENT: 'production',
  ALLOWED_ORIGINS: ORIGIN,
  INIT_DATA_MAX_AGE_S: '3600',
  SESSION_TTL_S: '600',
  TELEGRAM_BOT_TOKEN: BOT,
  SESSION_SECRET: 's'.repeat(48),
  SUPABASE_URL: 'https://db.example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
};

function meRow(overrides: Record<string, unknown> = {}) {
  return {
    user: { id: UID, telegramId: 42, username: 'alice', firstName: 'Alice', lastName: null, photoUrl: null, xp: 0, level: 1, createdAt: '2026-01-01T00:00:00Z', isBanned: false, ...overrides },
    settings: { theme: 'system', language: 'ru', sound: true, haptics: true, notifications: true, cardSkin: 'classic', fourColorSuits: false },
    stats: [],
  };
}

let rpcCalls: { fn: string; body: Record<string, unknown>; auth: string | null }[];
let nextRow: unknown;

beforeEach(() => {
  rpcCalls = [];
  nextRow = meRow();
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const fn = url.split('/rpc/')[1]!;
    rpcCalls.push({ fn, body: JSON.parse(String(init.body)), auth: new Headers(init.headers).get('authorization') });
    return new Response(JSON.stringify(nextRow), { status: 200, headers: { 'content-type': 'application/json' } });
  }));
});
afterEach(() => vi.unstubAllGlobals());

async function initData(fields: Record<string, string> = {}) {
  const p = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id: 42, first_name: 'Alice', username: 'alice', photo_url: 'javascript:alert(1)' }),
    ...fields,
  });
  p.set('hash', await signInitData(p, BOT));
  return p.toString();
}

function req(app: ReturnType<typeof createApp>, path: string, init: RequestInit & { ip?: string } = {}) {
  const headers = new Headers(init.headers);
  headers.set('origin', ORIGIN);
  headers.set('cf-connecting-ip', init.ip ?? `10.0.0.${Math.floor(Math.random() * 250)}`);
  return app.request(path, { ...init, headers }, env);
}

describe('API worker', () => {
  it('logs in with valid initData, then uses the session', async () => {
    const app = createApp();
    const res = await req(app, '/v1/auth/telegram', { method: 'POST', body: JSON.stringify({ initData: await initData({ start_param: 'room_ABC123' }) }) });
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    const body = (await res.json()) as { token: string; startParam: string; user: Record<string, unknown> };
    expect(body.startParam).toBe('room_ABC123');
    expect(body.user).not.toHaveProperty('isBanned');
    // server sends the service key, sanitises the unsafe photo URL
    expect(rpcCalls[0]).toMatchObject({ fn: 'upsert_telegram_user', auth: 'Bearer service-role-key' });
    expect(rpcCalls[0]!.body.p_photo_url).toBeNull();
    expect(rpcCalls[0]!.body.p_telegram_id).toBe(42);

    const me = await req(app, '/v1/me', { headers: { authorization: `Bearer ${body.token}` } });
    expect(me.status).toBe(200);
    expect(rpcCalls[1]).toMatchObject({ fn: 'get_me', body: { p_user_id: UID } });

    const patch = await req(app, '/v1/me/settings', { method: 'PATCH', headers: { authorization: `Bearer ${body.token}` }, body: JSON.stringify({ theme: 'dark' }) });
    expect(patch.status).toBe(200);
    expect(rpcCalls[2]).toMatchObject({ fn: 'update_user_settings', body: { p_user_id: UID, p_patch: { theme: 'dark' } } });

    const bad = await req(app, '/v1/me/settings', { method: 'PATCH', headers: { authorization: `Bearer ${body.token}` }, body: JSON.stringify({ xp: 1e9 }) });
    expect(bad.status).toBe(400);

    nextRow = { gameType: 'durak', period: 'all', entries: [], me: null };
    const lb = await req(app, '/v1/leaderboard?game=durak&period=weekly', { headers: { authorization: `Bearer ${body.token}` } });
    expect(lb.status).toBe(200);
    const badLb = await req(app, '/v1/leaderboard?game=poker', { headers: { authorization: `Bearer ${body.token}` } });
    expect(badLb.status).toBe(400);
  });

  it('maps SQL business-rule errors (locked skin) to 403', async () => {
    const app = createApp();
    const login = await req(app, '/v1/auth/telegram', { method: 'POST', body: JSON.stringify({ initData: await initData() }) });
    const { token } = (await login.json()) as { token: string };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ code: 'P0001', message: 'skin_locked' }), { status: 400 })));
    const res = await req(app, '/v1/me/settings', { method: 'PATCH', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ cardSkin: 'royal-gold' }) });
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: 'skin_locked' });
  });

  it('rejects forged initData and never touches the database', async () => {
    const app = createApp();
    const forged = (await initData()).replace('Alice', 'Mallory');
    const res = await req(app, '/v1/auth/telegram', { method: 'POST', body: JSON.stringify({ initData: forged }) });
    expect(res.status).toBe(401);
    expect(rpcCalls).toHaveLength(0);
  });

  it('refuses banned users a session', async () => {
    nextRow = meRow({ isBanned: true });
    const res = await req(createApp(), '/v1/auth/telegram', { method: 'POST', body: JSON.stringify({ initData: await initData() }) });
    expect(res.status).toBe(403);
  });

  it('requires a session for protected routes', async () => {
    const app = createApp();
    expect((await req(app, '/v1/me')).status).toBe(401);
    expect((await req(app, '/v1/me', { headers: { authorization: 'Bearer junk' } })).status).toBe(401);
    expect((await req(app, '/v1/leaderboard')).status).toBe(401);
  });

  it('rate-limits login attempts per IP', async () => {
    const app = createApp();
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      const r = await req(app, '/v1/auth/telegram', { method: 'POST', ip: '203.0.113.9', body: JSON.stringify({ initData: 'x' }) });
      statuses.push(r.status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses.slice(10)).toEqual([429, 429]);
  });

  it('CORS: blocks unknown origins on preflight, rejects bad JSON and big bodies', async () => {
    const app = createApp();
    const pre = await app.request('/v1/me', { method: 'OPTIONS', headers: { origin: 'https://evil.example' } }, env);
    expect(pre.status).toBe(403);
    const ok = await app.request('/v1/me', { method: 'OPTIONS', headers: { origin: ORIGIN } }, env);
    expect(ok.status).toBe(204);
    expect((await req(app, '/v1/auth/telegram', { method: 'POST', body: '{nope' })).status).toBe(400);
    expect((await req(app, '/v1/auth/telegram', { method: 'POST', body: JSON.stringify({ initData: 'a'.repeat(20000) }) })).status).toBe(413);
  });

  it('health reports configuration without leaking values', async () => {
    const res = await createApp().request('/v1/health', {}, { ...env, SESSION_SECRET: 'tiny-secret-xyz' });
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain('tiny-secret-xyz');
  });

  it('health flags a malformed SUPABASE_URL by name only', async () => {
    const bad = 'pnpm exec wrangler secret put SUPABASE_URL';
    const res = await createApp().request('/v1/health', {}, { ...env, SUPABASE_URL: bad });
    expect(res.status).toBe(503);
    const text = await res.text();
    expect(text).toContain('SUPABASE_URL');
    expect(text).not.toContain('pnpm exec');
    const ok = await createApp().request('/v1/health', {}, env);
    expect(ok.status).toBe(200);
  });
});
