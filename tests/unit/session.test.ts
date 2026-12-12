import { describe, expect, it } from 'vitest';
import { SignJWT } from 'jose';
import { issueSession, verifySession } from '../../workers/api/src/session';

const SECRET = 'x'.repeat(48);
const SUB = '3f1c2b9e-8a7d-4c6b-9e5f-1a2b3c4d5e6f';

describe('session tokens', () => {
  it('round-trips claims', async () => {
    const { token, expiresAt } = await issueSession({ sub: SUB, tg: 42 }, SECRET, 600);
    expect(expiresAt).toBeGreaterThan(Date.now() / 1000);
    expect(await verifySession(token, SECRET)).toEqual({ sub: SUB, tg: 42 });
  });

  it('rejects wrong secret, expiry and tampering', async () => {
    const { token } = await issueSession({ sub: SUB, tg: 42 }, SECRET, 600);
    await expect(verifySession(token, 'y'.repeat(48))).rejects.toThrow();
    const expired = await issueSession({ sub: SUB, tg: 42 }, SECRET, 60, Math.floor(Date.now() / 1000) - 3600);
    await expect(verifySession(expired.token, SECRET)).rejects.toThrow();
    const [h, , s] = token.split('.');
    const forgedPayload = Buffer.from(JSON.stringify({ sub: SUB, tg: 1, iss: 'card-arena', aud: 'card-arena-client', exp: 9e9 })).toString('base64url');
    await expect(verifySession(`${h}.${forgedPayload}.${s}`, SECRET)).rejects.toThrow();
  });

  it('rejects tokens with a foreign issuer or bad subject', async () => {
    const key = new TextEncoder().encode(SECRET);
    const foreign = await new SignJWT({ tg: 1 }).setProtectedHeader({ alg: 'HS256' }).setSubject(SUB)
      .setIssuer('someone-else').setAudience('card-arena-client').setExpirationTime('1h').sign(key);
    await expect(verifySession(foreign, SECRET)).rejects.toThrow();
    const badSub = await new SignJWT({ tg: 1 }).setProtectedHeader({ alg: 'HS256' }).setSubject('not-a-uuid')
      .setIssuer('card-arena').setAudience('card-arena-client').setExpirationTime('1h').sign(key);
    await expect(verifySession(badSub, SECRET)).rejects.toThrow('invalid claims');
  });
});
