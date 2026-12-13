/**
 * LOCAL smoke test for the online game server: N signed-in users create/join a room over the real API
 * and play a whole game through WebSockets, picking random legal moves from their own views.
 *
 *   TELEGRAM_BOT_TOKEN=... API=http://localhost:8787 ORIGIN=http://localhost:5173 pnpm tsx scripts/online-smoke.ts durak 3
 */
import { signInitData } from '../workers/api/src/telegram-auth';

const API = process.env.API ?? 'http://localhost:8787';
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:5173';
const game = process.argv[2] ?? 'durak';
const n = Number(process.argv[3] ?? 2);
const mode = process.argv[4] ?? 'room'; // room | match
const token = process.env.TELEGRAM_BOT_TOKEN!;

async function login(id: number, name: string) {
  const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: name, username: `${name.toLowerCase()}${id}` }) });
  p.set('hash', await signInitData(p, token));
  const r = await fetch(`${API}/v1/auth/telegram`, { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN }, body: JSON.stringify({ initData: p.toString() }) });
  if (!r.ok) throw new Error(`login ${r.status} ${await r.text()}`);
  return ((await r.json()) as { token: string }).token;
}

const call = async (tok: string, path: string, body?: unknown) => {
  const r = await fetch(`${API}${path}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json', origin: ORIGIN }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  if (!r.ok) throw new Error(`${path} ${r.status} ${JSON.stringify(j)}`);
  return j as any;
};

const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]!;

/** A random legal-looking move from a player's own view (the server validates; errors are retried). */
function chooseMove(g: string, v: any, me: number): any | null {
  if (g === 'durak') {
    const l = v.legal;
    const opts: any[] = [];
    for (const c of l.attack) opts.push({ type: 'attack', card: c });
    for (const d of l.defend) for (const c of d.cards) opts.push({ type: 'defend', attackIndex: d.attackIndex, card: c });
    for (const c of l.transfer) opts.push({ type: 'transfer', card: c });
    if (l.canTake) opts.push({ type: 'take' });
    if (l.canPass) opts.push({ type: 'pass' }, { type: 'pass' });
    return opts.length ? pick(opts) : null;
  }
  if (g === 'game108') {
    if (v.turn !== me || v.phase !== 'playing') return null;
    if (v.legal.length) { const c = pick(v.legal) as any; return c.rank === 12 ? { type: 'play', card: c, suit: 'hearts' } : { type: 'play', card: c }; }
    return v.canDraw ? { type: 'draw' } : v.canPass ? { type: 'pass' } : null;
  }
  if (g === 'kozel') {
    if (v.phase !== 'playing') return null;
    if (!v.plays.length) return v.leader === me ? { type: 'lead', cards: [pick(v.hand)] } : null;
    if (v.turn !== me) return null;
    return { type: 'discard', cards: v.hand.slice(0, v.need) };
  }
  if (g === 'thousand') {
    if (v.turn !== me) return null;
    if (v.phase === 'bidding') return Math.random() < 0.5 && v.bid + 5 <= v.maxBid ? { type: 'bid', amount: v.bid + 5 } : { type: 'pass' };
    if (v.phase === 'prikup') { const need = v.active.length === 2 ? v.prikupShown.length : v.active.length - 1; return { type: 'distribute', cards: v.hand.slice(0, need), bid: v.bid }; }
    if (v.phase === 'playing') return { type: 'play', card: pick(v.legal) };
  }
  return null;
}

async function main() {
  const toks = await Promise.all(Array.from({ length: n }, (_, i) => login(900000 + i, ['Anna', 'Boris', 'Vera', 'Gleb', 'Dina', 'Egor'][i]!)));
  let code: string;
  if (mode === 'match') {
    const codes = await Promise.all(toks.map((t) => call(t, '/v1/match', { game, variant: game === 'durak' ? 'podkidnoy' : 'classic', maxPlayers: n })));
    code = codes[0].code;
    console.log('matched codes', codes.map((c: any) => c.code).join(','));
  } else {
    code = (await call(toks[0]!, '/v1/rooms', { game, variant: game === 'durak' ? 'podkidnoy' : 'classic', maxPlayers: n, turnSeconds: 15 })).code;
  }
  console.log('room', code);
  const results: any[] = [];
  await Promise.all(toks.map(async (tok, i) => {
    const j = await call(tok, `/v1/rooms/${code}/join`, {});
    const ws = new WebSocket(`${j.wsUrl}?ticket=${encodeURIComponent(j.ticket)}`);
    let me: number | null = null;
    let errors = 0;
    let lastGame: any = null;
    const codes: Record<string, number> = {};
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout player ${i}`)), 900_000);
      let timer2: ReturnType<typeof setTimeout> | null = null;
      const tryMove = (delay: number) => {
        if (timer2) clearTimeout(timer2);
        timer2 = setTimeout(() => {
          timer2 = null;
          const g = lastGame;
          if (!g || g.paused || !g.awaiting.includes(me)) return;
          const a = chooseMove(game, g.view, me!);
          if (a) ws.send(JSON.stringify({ t: 'act', a }));
        }, delay);
      };
      ws.onmessage = (ev) => {
        const m = JSON.parse(String(ev.data));
        if (m.t === 'room') {
          me = m.you;
          if (i === 0 && mode === 'room' && m.room.status === 'lobby' && m.room.seats.every((s: any) => s.kind !== 'empty')) ws.send(JSON.stringify({ t: 'start' }));
        } else if (m.t === 'game') {
          lastGame = m;
          if (m.paused) { ws.send(JSON.stringify({ t: 'next' })); return; }
          tryMove(10 + Math.random() * 30);
        } else if (m.t === 'error') {
          errors++;
          codes[m.code] = (codes[m.code] ?? 0) + 1;
          tryMove(m.code === 'rate_limited' ? 1000 : 40);
        } else if (m.t === 'result') {
          if (i === 0) results.push(...m.results);
          clearTimeout(timer);
          ws.close();
          resolve();
        }
      };
      ws.onerror = (e) => reject(e);
    });
    console.log(`player ${i} finished, rejected moves: ${errors} ${JSON.stringify(codes)}`);
  }));
  console.log('results', JSON.stringify(results.map((r) => [r.name, r.result, r.place, r.xpGained, r.ratingBefore, r.ratingAfter])));
  const hist = await call(toks[0]!, '/v1/me/history');
  console.log('history entries for player 0:', hist.length);
}
main().catch((e) => { console.error(e); process.exit(1); });
