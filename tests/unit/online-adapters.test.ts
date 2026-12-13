import { describe, expect, it } from 'vitest';
import { createRng, ONLINE_GAMES, kozelBotClaim, type OnlineGameId } from '@card-arena/game-engines';

const CASES: [OnlineGameId, number, string][] = [
  ['durak', 2, 'podkidnoy'], ['durak', 4, 'perevodnoy'], ['durak', 6, 'podkidnoy'],
  ['kozel', 4, 'classic'], ['kozel', 2, 'classic'],
  ['game108', 2, 'classic'], ['game108', 5, 'classic'],
  ['thousand', 2, 'classic'], ['thousand', 3, 'classic'], ['thousand', 4, 'classic'],
];

describe('online adapters', () => {
  it.each(CASES)('%s with %i players plays to the end through the uniform interface', (id, n, variant) => {
    const g = ONLINE_GAMES[id];
    for (let k = 0; k < 6; k++) {
      const rng = createRng(k * 31 + n);
      let s = g.create(n, k + 1, variant, g.sanitizeRules(variant, {}));
      let steps = 0;
      while (!g.finished(s)) {
        if (g.paused(s)) { s = g.next(s); continue; }
        const seats = g.awaiting(s);
        expect(seats.length).toBeGreaterThan(0);
        const seat = seats[Math.floor(rng() * seats.length)]!;
        const a = (id === 'kozel' ? kozelBotClaim(s as never, (seat + 1) % n, rng) : null) ?? g.auto(s, seat, rng);
        expect(a).not.toBeNull();
        s = g.apply(s, a);
        expect(++steps).toBeLessThan(100_000);
      }
      const out = g.outcome(s);
      expect(out).toHaveLength(n);
      expect(out.filter((o) => o.result === 'win').length + out.filter((o) => o.result === 'draw').length).toBeGreaterThan(0);
      for (let seat = 0; seat < n; seat++) expect(() => JSON.stringify(g.view(s, seat))).not.toThrow();
    }
  });

  it('views never leak other hands', () => {
    const g = ONLINE_GAMES.thousand;
    const s = g.create(3, 5, 'classic', {});
    const v = JSON.stringify(g.view(s, 0));
    expect(v).not.toContain('"prikup":[');
    expect(JSON.parse(v).players[1].hand).toBeUndefined();
  });

  it('rejects malformed actions and forces the acting seat', () => {
    const d = ONLINE_GAMES.durak;
    expect(d.parseAction({ type: 'attack', card: { suit: 'spades', rank: 15 } }, 0)).toBeNull();
    expect(d.parseAction({ type: 'attack', card: { suit: 'x', rank: 10 } }, 0)).toBeNull();
    expect(d.parseAction({ type: 'hack' }, 0)).toBeNull();
    expect(d.parseAction({ type: 'pass', player: 3 }, 1)).toEqual({ type: 'pass', player: 1 });
    expect(ONLINE_GAMES.kozel.parseAction({ type: 'lead', cards: [] }, 0)).toBeNull();
    expect(ONLINE_GAMES.thousand.parseAction({ type: 'bid', amount: 1e9 }, 0)).toBeNull();
    expect(ONLINE_GAMES.game108.parseAction({ type: 'play', card: { suit: 'hearts', rank: 12 }, suit: 'nope' }, 0)).toBeNull();
    expect(ONLINE_GAMES.durak.sanitizeRules('podkidnoy', { firstBoutLimit: 99, evil: true })).toEqual({ firstBoutLimit: 5, throwIn: 'all' });
  });
});
