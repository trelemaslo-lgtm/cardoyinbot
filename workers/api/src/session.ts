import { SignJWT, jwtVerify } from 'jose';

/**
 * Short-lived session token issued after initData verification.
 * HS256 with a server-only secret. The game-server Worker verifies the same token
 * when a client opens a WebSocket (Phase 2).
 */
export interface SessionClaims {
  /** users.id (uuid) */
  sub: string;
  /** Telegram user id */
  tg: number;
}

const ISSUER = 'card-arena';
const AUDIENCE = 'card-arena-client';

function key(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

export async function issueSession(claims: SessionClaims, secret: string, ttlSeconds: number, now = Math.floor(Date.now() / 1000)) {
  const exp = now + ttlSeconds;
  const token = await new SignJWT({ tg: claims.tg })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(claims.sub)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt(now)
    .setExpirationTime(exp)
    .sign(key(secret));
  return { token, expiresAt: exp };
}

export async function verifySession(token: string, secret: string): Promise<SessionClaims> {
  const { payload } = await jwtVerify(token, key(secret), {
    issuer: ISSUER,
    audience: AUDIENCE,
    algorithms: ['HS256'],
  });
  if (typeof payload.sub !== 'string' || !/^[0-9a-f-]{36}$/i.test(payload.sub) || typeof payload.tg !== 'number') {
    throw new Error('invalid claims');
  }
  return { sub: payload.sub, tg: payload.tg };
}
