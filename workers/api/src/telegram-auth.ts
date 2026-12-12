/**
 * Telegram Mini App initData verification.
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 *
 *   secret_key = HMAC_SHA256(key = "WebAppData", data = bot_token)
 *   hash       = hex(HMAC_SHA256(key = secret_key, data = data_check_string))
 *
 * data_check_string = all fields except `hash`, as "key=value", sorted by key, joined with "\n".
 * Uses only Web Crypto so it runs in Workers, Node 20+ and browsers (tests).
 */

export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
  photo_url?: string;
}

export interface VerifiedInitData {
  user: TelegramUser;
  authDate: number;
  queryId: string | null;
  startParam: string | null;
  chatType: string | null;
}

export class InitDataError extends Error {
  constructor(
    message: string,
    readonly reason: 'malformed' | 'missing_hash' | 'bad_signature' | 'expired' | 'future' | 'no_user',
  ) {
    super(message);
  }
}

const enc = new TextEncoder();

async function hmac(key: ArrayBuffer | Uint8Array, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(data));
}

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time comparison of two equal-length hex strings. */
function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function buildDataCheckString(params: URLSearchParams): string {
  const pairs: string[] = [];
  for (const [k, v] of params) if (k !== 'hash') pairs.push(`${k}=${v}`);
  return pairs.sort().join('\n');
}

export async function signInitData(params: URLSearchParams, botToken: string): Promise<string> {
  const secret = await hmac(enc.encode('WebAppData'), botToken);
  return toHex(await hmac(secret, buildDataCheckString(params)));
}

export async function verifyInitData(
  initData: string,
  botToken: string,
  opts: { maxAgeSeconds: number; now?: number },
): Promise<VerifiedInitData> {
  if (typeof initData !== 'string' || initData.length === 0 || initData.length > 8192) {
    throw new InitDataError('initData missing or too long', 'malformed');
  }
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(initData);
  } catch {
    throw new InitDataError('initData is not a query string', 'malformed');
  }
  const hash = params.get('hash');
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) throw new InitDataError('hash missing', 'missing_hash');
  // duplicated keys would make the data-check-string ambiguous
  const keys = [...params.keys()];
  if (new Set(keys).size !== keys.length) throw new InitDataError('duplicate keys', 'malformed');

  const expected = await signInitData(params, botToken);
  if (!timingSafeEqualHex(expected, hash)) throw new InitDataError('signature mismatch', 'bad_signature');

  const authDate = Number(params.get('auth_date'));
  if (!Number.isInteger(authDate) || authDate <= 0) throw new InitDataError('auth_date invalid', 'malformed');
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  if (authDate > now + 60) throw new InitDataError('auth_date in the future', 'future');
  if (now - authDate > opts.maxAgeSeconds) throw new InitDataError('initData expired', 'expired');

  const rawUser = params.get('user');
  if (!rawUser) throw new InitDataError('user missing', 'no_user');
  let user: TelegramUser;
  try {
    user = JSON.parse(rawUser) as TelegramUser;
  } catch {
    throw new InitDataError('user is not JSON', 'malformed');
  }
  if (!user || !Number.isSafeInteger(user.id) || user.id <= 0 || typeof user.first_name !== 'string') {
    throw new InitDataError('user fields invalid', 'no_user');
  }

  return {
    user,
    authDate,
    queryId: params.get('query_id'),
    startParam: params.get('start_param'),
    chatType: params.get('chat_type'),
  };
}
