import { describe, expect, it } from 'vitest';
import { buildDataCheckString, signInitData, verifyInitData, InitDataError } from '../../workers/api/src/telegram-auth';

const BOT = '123456789:AAEhBP0av28tESTtoken_ABCDEFGHIJKLMNOP';
const NOW = 1_800_000_000;

async function make(fields: Record<string, string>, token = BOT) {
  const p = new URLSearchParams(fields);
  p.set('hash', await signInitData(p, token));
  return p.toString();
}

const user = JSON.stringify({ id: 42, first_name: 'Алиса', username: 'alice', language_code: 'ru' });

describe('verifyInitData', () => {
  it('accepts correctly signed data', async () => {
    const init = await make({ auth_date: String(NOW - 10), query_id: 'AAA', user, start_param: 'room_ABC123' });
    const v = await verifyInitData(init, BOT, { maxAgeSeconds: 3600, now: NOW });
    expect(v.user.id).toBe(42);
    expect(v.user.first_name).toBe('Алиса');
    expect(v.startParam).toBe('room_ABC123');
  });

  it('matches the reference algorithm (HMAC key = HMAC("WebAppData", token))', async () => {
    // Independent implementation with node:crypto as a cross-check.
    const { createHmac } = await import('node:crypto');
    const p = new URLSearchParams({ auth_date: String(NOW), user });
    const secret = createHmac('sha256', 'WebAppData').update(BOT).digest();
    const expected = createHmac('sha256', secret).update(buildDataCheckString(p)).digest('hex');
    expect(await signInitData(p, BOT)).toBe(expected);
  });

  it('rejects a tampered user field', async () => {
    const init = await make({ auth_date: String(NOW), user });
    const tampered = init.replace('alice', 'mallory');
    await expect(verifyInitData(tampered, BOT, { maxAgeSeconds: 3600, now: NOW })).rejects.toMatchObject({ reason: 'bad_signature' });
  });

  it('rejects data signed by another bot', async () => {
    const init = await make({ auth_date: String(NOW), user }, '987654321:ZZZotherBotTokenXXXXXXXXXXXXXXXXXX');
    await expect(verifyInitData(init, BOT, { maxAgeSeconds: 3600, now: NOW })).rejects.toBeInstanceOf(InitDataError);
  });

  it('rejects expired and future-dated data', async () => {
    const old = await make({ auth_date: String(NOW - 7200), user });
    await expect(verifyInitData(old, BOT, { maxAgeSeconds: 3600, now: NOW })).rejects.toMatchObject({ reason: 'expired' });
    const future = await make({ auth_date: String(NOW + 3600), user });
    await expect(verifyInitData(future, BOT, { maxAgeSeconds: 3600, now: NOW })).rejects.toMatchObject({ reason: 'future' });
  });

  it('rejects missing hash, duplicate keys, empty and oversized input', async () => {
    const opts = { maxAgeSeconds: 3600, now: NOW };
    await expect(verifyInitData(`auth_date=${NOW}&user=${encodeURIComponent(user)}`, BOT, opts)).rejects.toMatchObject({ reason: 'missing_hash' });
    const init = await make({ auth_date: String(NOW), user });
    await expect(verifyInitData(`${init}&auth_date=${NOW}`, BOT, opts)).rejects.toMatchObject({ reason: 'malformed' });
    await expect(verifyInitData('', BOT, opts)).rejects.toMatchObject({ reason: 'malformed' });
    await expect(verifyInitData('a='.padEnd(9000, 'x'), BOT, opts)).rejects.toMatchObject({ reason: 'malformed' });
  });

  it('rejects signed data without a valid user', async () => {
    const noUser = await make({ auth_date: String(NOW) });
    await expect(verifyInitData(noUser, BOT, { maxAgeSeconds: 3600, now: NOW })).rejects.toMatchObject({ reason: 'no_user' });
    const badUser = await make({ auth_date: String(NOW), user: JSON.stringify({ id: -5, first_name: 'x' }) });
    await expect(verifyInitData(badUser, BOT, { maxAgeSeconds: 3600, now: NOW })).rejects.toMatchObject({ reason: 'no_user' });
  });
});
