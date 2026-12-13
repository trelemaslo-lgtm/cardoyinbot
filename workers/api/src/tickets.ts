import { SignJWT, jwtVerify } from 'jose';

/**
 * One-minute ticket for opening a room WebSocket. Browsers cannot set headers on a WebSocket, so the
 * client trades its session (sent in the Authorization header) for this single-room ticket.
 */
export interface PlayerTicket {
  sub: string;
  room: string;
  name: string;
  photo: string | null;
  level: number;
  rating: number;
  premium: boolean;
  frame: string;
  title: string;
}

const AUD = 'card-arena-ws';
const key = (secret: string) => new TextEncoder().encode(secret);

export async function issueTicket(t: PlayerTicket, secret: string, ttl = 60): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ room: t.room, name: t.name, photo: t.photo, level: t.level, rating: t.rating, prem: t.premium, frame: t.frame, title: t.title })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(t.sub)
    .setIssuer('card-arena')
    .setAudience(AUD)
    .setIssuedAt(now)
    .setExpirationTime(now + ttl)
    .sign(key(secret));
}

export async function verifyTicket(token: string, secret: string): Promise<PlayerTicket> {
  const { payload: p } = await jwtVerify(token, key(secret), { issuer: 'card-arena', audience: AUD, algorithms: ['HS256'] });
  if (typeof p.sub !== 'string' || typeof p.room !== 'string' || typeof p.name !== 'string') throw new Error('bad ticket');
  return {
    sub: p.sub,
    room: p.room,
    name: p.name,
    photo: typeof p.photo === 'string' ? p.photo : null,
    level: typeof p.level === 'number' ? p.level : 1,
    rating: typeof p.rating === 'number' ? p.rating : 1000,
    premium: p.prem === true,
    frame: typeof p.frame === 'string' ? p.frame : 'none',
    title: typeof p.title === 'string' ? p.title : 'none',
  };
}
