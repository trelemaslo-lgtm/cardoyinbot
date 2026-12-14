import { coinPack, parseStarPayload, promoBonus, type CoinPackId, type CoinPromo } from '@card-arena/shared-types';
import type { Env } from './env';
import { DbError, rpc } from './supabase';

/**
 * Telegram Bot API side of the Worker: CardCoin invoices paid in Telegram Stars (XTR) and the bot webhook.
 *
 * Money flow: the Mini App asks the Worker for an invoice link → Telegram shows its own payment sheet →
 * Telegram sends `pre_checkout_query` (we check pack and amount) → after payment Telegram sends
 * `successful_payment` → only then the database credits the coins, once per Telegram charge id.
 * The client never tells us that it paid.
 */

const API = 'https://api.telegram.org';

export async function botApi<T = unknown>(env: Env, method: string, body: unknown): Promise<{ ok: boolean; result?: T; description?: string }> {
  const res = await fetch(`${API}/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }))) as { ok: boolean; result?: T; description?: string };
}

/**
 * Webhook secret derived from SESSION_SECRET (so there is no extra secret to set up). Telegram sends it back
 * in the X-Telegram-Bot-Api-Secret-Token header of every update.
 */
export async function webhookSecret(env: Env): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('telegram-webhook-v1')));
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

let webhookReady: string | null = null;

/** Points the bot's webhook at this Worker (once per isolate; Telegram keeps it). */
export async function ensureWebhook(env: Env, origin: string): Promise<void> {
  // Only the deployed Worker owns the webhook: a local `wrangler dev` must never take it over.
  if (env.ENVIRONMENT !== 'production' || !origin.startsWith('https://')) return;
  const url = `${origin}/v1/telegram/webhook`;
  if (webhookReady === url) return;
  const info = await botApi<{ url: string; allowed_updates?: string[] }>(env, 'getWebhookInfo', {});
  if (!(info.ok && info.result?.url === url)) {
    const set = await botApi(env, 'setWebhook', {
      url,
      secret_token: await webhookSecret(env),
      allowed_updates: ['message', 'pre_checkout_query'],
      drop_pending_updates: false,
    });
    if (!set.ok) throw new Error(`setWebhook failed: ${set.description ?? 'unknown'}`);
  }
  webhookReady = url;
}

export async function createCoinInvoice(env: Env, userId: string, packId: CoinPackId, promo: CoinPromo | null = null): Promise<string> {
  const pack = coinPack(packId)!;
  const bonus = promoBonus(pack.coins, promo);
  const total = pack.coins + bonus;
  const res = await botApi<string>(env, 'createInvoiceLink', {
    title: `${total.toLocaleString('ru-RU')} CardCoin`,
    description:
      (bonus > 0 ? `${promo!.title}: +${bonus} CC в подарок. ` : '') +
      'CardCoin для оформления и Премиума в CARD ARENA. Не передаётся другим игрокам и не участвует в ставках.',
    payload: `cc|${pack.id}|${userId}${promo && bonus > 0 ? `|${promo.id}` : ''}`,
    currency: 'XTR',
    prices: [{ label: `${total} CardCoin`, amount: pack.stars }],
  });
  if (!res.ok || typeof res.result !== 'string') throw new Error(`createInvoiceLink failed: ${res.description ?? 'unknown'}`);
  return res.result;
}

interface TgUpdate {
  pre_checkout_query?: { id: string; from: { id: number }; currency: string; total_amount: number; invoice_payload: string };
  message?: {
    chat: { id: number; type: string };
    from?: { id: number; first_name?: string };
    text?: string;
    successful_payment?: { currency: string; total_amount: number; invoice_payload: string; telegram_payment_charge_id: string };
    refunded_payment?: { currency: string; total_amount: number; invoice_payload: string; telegram_payment_charge_id: string };
  };
}

/**
 * Handles one webhook update. Throws when the database is unreachable so the Worker answers 500 and Telegram
 * retries (a paid order must not be lost).
 */
export async function handleUpdate(env: Env, u: TgUpdate): Promise<void> {
  const q = u.pre_checkout_query;
  if (q) {
    const p = parseStarPayload(q.invoice_payload);
    const ok = !!p && q.currency === 'XTR' && q.total_amount === p.pack.stars;
    await botApi(env, 'answerPreCheckoutQuery', ok ? { pre_checkout_query_id: q.id, ok: true } : { pre_checkout_query_id: q.id, ok: false, error_message: 'Этот счёт устарел. Откройте магазин ещё раз.' });
    return;
  }
  const m = u.message;
  if (!m) return;

  const paid = m.successful_payment;
  if (paid) {
    const p = parseStarPayload(paid.invoice_payload);
    if (!p || paid.currency !== 'XTR' || !m.from) {
      console.error('payment with unexpected payload', paid.telegram_payment_charge_id);
      return;
    }
    let credited: number = p.pack.coins;
    try {
      const r = await rpc<{ credited?: number }>(env, 'credit_star_purchase', {
        p_user_id: p.userId,
        p_telegram_id: m.from.id,
        p_pack: p.pack.id,
        p_stars: paid.total_amount,
        p_charge_id: paid.telegram_payment_charge_id,
        p_promo: p.promo,
      });
      if (typeof r?.credited === 'number') credited = r.credited;
    } catch (e) {
      // A rule violation (wrong amount or buyer) will not get better by retrying: log it for a manual refund.
      if (e instanceof DbError && e.code === 'P0001') {
        console.error('payment rejected', paid.telegram_payment_charge_id, e.message);
        return;
      }
      throw e;
    }
    await botApi(env, 'sendMessage', { chat_id: m.chat.id, text: `✅ Зачислено ${credited} CardCoin. Спасибо!` }).catch(() => null);
    return;
  }

  const refund = m.refunded_payment;
  if (refund) {
    await rpc(env, 'refund_star_purchase', { p_charge_id: refund.telegram_payment_charge_id });
    return;
  }

  // /start [param] in a private chat: a button that opens the Mini App (keeping room/referral links).
  if (m.chat.type === 'private' && typeof m.text === 'string' && /^\/start(\s|$)/.test(m.text)) {
    const param = m.text.split(/\s+/)[1];
    const safe = param && /^[A-Za-z0-9_-]{1,64}$/.test(param) ? param : null;
    const link = `https://t.me/${env.BOT_USERNAME ?? 'cardoyinbot'}/${env.MINIAPP_SHORT_NAME ?? 'play'}${safe ? `?startapp=${safe}` : ''}`;
    await botApi(env, 'sendMessage', {
      chat_id: m.chat.id,
      text: '🃏 CARD ARENA — Дурак, Козёл, 108 и Тысяча онлайн с друзьями.\n🃏 Durak, Kozyol, 108 va Mingtalik — do\'stlar bilan onlayn.',
      reply_markup: { inline_keyboard: [[{ text: '▶️ Играть / O\'ynash', url: link }]] },
    }).catch(() => null);
  }
}
