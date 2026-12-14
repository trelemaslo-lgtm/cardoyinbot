import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_PACKS, parseStarPayload } from '@card-arena/shared-types';
import { createApp } from '../../workers/api/src/app';
import { issueSession } from '../../workers/api/src/session';
import { webhookSecret } from '../../workers/api/src/telegram-bot';
import type { Env } from '../../workers/api/src/env';

const USER = '3f1c2b9e-8a7d-4c6b-9e5f-1a2b3c4d5e6f';
const env: Env = {
  ENVIRONMENT: 'production',
  ALLOWED_ORIGINS: 'https://app.test',
  INIT_DATA_MAX_AGE_S: '86400',
  SESSION_TTL_S: '3600',
  TELEGRAM_BOT_TOKEN: '123456:' + 'A'.repeat(35),
  SESSION_SECRET: 's'.repeat(48),
  SUPABASE_URL: 'https://db.test',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key',
};

type Call = { url: string; body: Record<string, unknown> };
let calls: Call[];
let dbReply: (fn: string) => Response;

beforeEach(() => {
  calls = [];
  dbReply = () => new Response(JSON.stringify({ duplicate: false, credited: 1100, coins: 1100 }), { status: 200 });
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    calls.push({ url, body });
    if (url.startsWith('https://db.test/rest/v1/rpc/')) return dbReply(url.split('/').pop()!);
    if (url.endsWith('/getWebhookInfo')) return Response.json({ ok: true, result: { url: '' } });
    if (url.endsWith('/createInvoiceLink')) return Response.json({ ok: true, result: 'https://t.me/$invoice123' });
    return Response.json({ ok: true, result: true });
  });
});
afterEach(() => vi.unstubAllGlobals());

const app = createApp();
const hook = async (update: unknown, secret?: string) =>
  app.request('https://api.test/v1/telegram/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': secret ?? (await webhookSecret(env)) },
    body: JSON.stringify(update),
  }, env);
const tg = (method: string) => calls.find((c) => c.url.endsWith(`/${method}`));

describe('Stars payments', () => {
  it('payload round-trips and rejects junk', () => {
    expect(parseStarPayload(`cc|cc1100|${USER}`)?.pack.coins).toBe(1100);
    expect(parseStarPayload(`cc|cc999|${USER}`)).toBeNull();
    expect(parseStarPayload('cc|cc1100|not-a-user')).toBeNull();
    expect(COIN_PACKS.every((p, i) => i === 0 || p.coins / p.stars > COIN_PACKS[i - 1]!.coins / COIN_PACKS[i - 1]!.stars)).toBe(true);
  });

  it('creates an XTR invoice for a known pack, server-side', async () => {
    const { token } = await issueSession({ sub: USER, tg: 42 }, env.SESSION_SECRET, 600);
    const res = await app.request('https://api.test/v1/shop/coins', {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ pack: 'cc1100' }),
    }, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: 'https://t.me/$invoice123' });
    expect(tg('setWebhook')?.body).toMatchObject({ url: 'https://api.test/v1/telegram/webhook', secret_token: await webhookSecret(env) });
    expect(tg('createInvoiceLink')?.body).toMatchObject({ currency: 'XTR', payload: `cc|cc1100|${USER}`, prices: [{ amount: 100 }] });

    const bad = await app.request('https://api.test/v1/shop/coins', {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ pack: 'free' }),
    }, env);
    expect(bad.status).toBe(400);
  });

  it('rejects webhook calls without the secret', async () => {
    const res = await hook({ message: { chat: { id: 1, type: 'private' }, text: '/start' } }, 'wrong');
    expect(res.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it('approves a correct pre-checkout and refuses a tampered amount', async () => {
    await hook({ pre_checkout_query: { id: 'q1', from: { id: 42 }, currency: 'XTR', total_amount: 100, invoice_payload: `cc|cc1100|${USER}` } });
    expect(tg('answerPreCheckoutQuery')?.body).toEqual({ pre_checkout_query_id: 'q1', ok: true });
    calls = [];
    await hook({ pre_checkout_query: { id: 'q2', from: { id: 42 }, currency: 'XTR', total_amount: 1, invoice_payload: `cc|cc1100|${USER}` } });
    expect(tg('answerPreCheckoutQuery')?.body).toMatchObject({ pre_checkout_query_id: 'q2', ok: false });
  });

  it('credits coins only from successful_payment, through the database', async () => {
    const res = await hook({
      message: {
        chat: { id: 42, type: 'private' }, from: { id: 42 },
        successful_payment: { currency: 'XTR', total_amount: 100, invoice_payload: `cc|cc1100|${USER}`, telegram_payment_charge_id: 'ch_1' },
      },
    });
    expect(res.status).toBe(200);
    const credit = calls.find((c) => c.url.endsWith('/rpc/credit_star_purchase'));
    expect(credit?.body).toEqual({ p_user_id: USER, p_telegram_id: 42, p_pack: 'cc1100', p_stars: 100, p_charge_id: 'ch_1', p_promo: null });
    expect(JSON.stringify(tg('sendMessage')?.body)).toContain('1100');
  });

  it('carries a running holiday promo through the invoice and credits what the database says', async () => {
    expect(parseStarPayload(`cc|cc1100|${USER}|newyear-2027`)?.promo).toBe('newyear-2027');
    expect(parseStarPayload(`cc|cc1100|${USER}|BAD PROMO`)).toBeNull();
    const promo = { id: 'newyear-2027', title: 'Новогодняя акция', bonusPct: 30, endsAt: '2027-01-07T19:00:00Z' };
    dbReply = (fn) => new Response(JSON.stringify(fn === 'get_coin_promo' ? promo : { duplicate: false, credited: 1430, bonus: 330, coins: 1430 }), { status: 200 });
    const { token } = await issueSession({ sub: USER, tg: 42 }, env.SESSION_SECRET, 600);
    await app.request('https://api.test/v1/shop/coins', {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ pack: 'cc1100' }),
    }, env);
    const inv = tg('createInvoiceLink')?.body;
    expect(inv).toMatchObject({ payload: `cc|cc1100|${USER}|newyear-2027`, prices: [{ amount: 100 }] });
    expect(JSON.stringify(inv)).toContain('330');
    calls = [];
    await hook({ message: { chat: { id: 42, type: 'private' }, from: { id: 42 },
      successful_payment: { currency: 'XTR', total_amount: 100, invoice_payload: `cc|cc1100|${USER}|newyear-2027`, telegram_payment_charge_id: 'ch_9' } } });
    expect(calls.find((c) => c.url.endsWith('/rpc/credit_star_purchase'))?.body).toMatchObject({ p_promo: 'newyear-2027' });
    expect(JSON.stringify(tg('sendMessage')?.body)).toContain('1430');
  });

  it('asks Telegram to retry when the database is down, but not for a rule violation', async () => {
    const paid = {
      message: { chat: { id: 42, type: 'private' }, from: { id: 42 }, successful_payment: { currency: 'XTR', total_amount: 100, invoice_payload: `cc|cc1100|${USER}`, telegram_payment_charge_id: 'ch_2' } },
    };
    dbReply = () => new Response('down', { status: 503 });
    expect((await hook(paid)).status).toBe(500);
    dbReply = () => new Response(JSON.stringify({ code: 'P0001', message: 'buyer_mismatch' }), { status: 400 });
    expect((await hook(paid)).status).toBe(200);
  });

  it('takes coins back on refund and answers /start with a play button', async () => {
    await hook({ message: { chat: { id: 42, type: 'private' }, from: { id: 42 }, refunded_payment: { currency: 'XTR', total_amount: 100, invoice_payload: `cc|cc1100|${USER}`, telegram_payment_charge_id: 'ch_1' } } });
    expect(calls.find((c) => c.url.endsWith('/rpc/refund_star_purchase'))?.body).toEqual({ p_charge_id: 'ch_1' });
    calls = [];
    await hook({ message: { chat: { id: 42, type: 'private' }, from: { id: 42 }, text: '/start ref_0123456789' } });
    expect(JSON.stringify(tg('sendMessage')?.body)).toContain('startapp=ref_0123456789');
  });
});
