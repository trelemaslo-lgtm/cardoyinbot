import { describe, expect, it } from 'vitest';
import { durak, createRng, type Card } from '@card-arena/game-engines';

const { newGame, applyAction, legalMoves, beats, countCards, chooseBotAction, viewFor, DurakError, hasAnyMove } = durak;
type State = durak.DurakState;

const c = (rank: number, suit: Card['suit']): Card => ({ rank: rank as Card['rank'], suit });

/** Builds a hand-crafted mid-game state for focused rule tests. */
function fixture(opts: {
  hands: Card[][];
  trump?: Card['suit'];
  deck?: Card[];
  variant?: 'podkidnoy' | 'perevodnoy';
  attacker?: number;
  boutNo?: number;
  throwIn?: 'all' | 'neighbors';
}): State {
  const base = newGame({ playerIds: opts.hands.map((_, i) => `p${i}`), seed: 1, rules: { variant: opts.variant ?? 'podkidnoy', throwIn: opts.throwIn ?? 'all' } });
  const trump = opts.trump ?? 'hearts';
  const deck = opts.deck ?? [];
  const attacker = opts.attacker ?? 0;
  const s: State = {
    ...base,
    players: opts.hands.map((h, i) => ({ id: `p${i}`, hand: h, out: false })),
    deck,
    trump,
    trumpCard: deck[deck.length - 1] ?? c(6, trump),
    discardCount: 0,
    table: [],
    attacker,
    defender: (attacker + 1) % opts.hands.length,
    boutNo: opts.boutNo ?? 2,
  };
  s.boutLimit = Math.min(s.boutNo === 1 ? 5 : 6, s.players[s.defender]!.hand.length);
  return s;
}

describe('Дурак: setup', () => {
  it('deals 6 cards each, trump is the bottom card, 36 cards total', () => {
    for (let n = 2; n <= 6; n++) {
      const s = newGame({ playerIds: Array.from({ length: n }, (_, i) => `p${i}`), seed: 42 + n });
      expect(s.players.every((p) => p.hand.length === 6)).toBe(true);
      expect(s.deck.length).toBe(36 - 6 * n);
      expect(s.trump).toBe(s.trumpCard.suit);
      if (s.deck.length) expect(s.deck[s.deck.length - 1]).toEqual(s.trumpCard);
      expect(countCards(s)).toBe(36);
      const ids = new Set([...s.deck, ...s.players.flatMap((p) => p.hand)].map((x) => `${x.rank}${x.suit}`));
      expect(ids.size).toBe(36);
    }
  });

  it('first attacker holds the lowest trump; defender sits to their left', () => {
    for (let seed = 1; seed < 50; seed++) {
      const s = newGame({ playerIds: ['a', 'b', 'c', 'd'], seed });
      const lowest = Math.min(...s.players.flatMap((p) => p.hand.filter((x) => x.suit === s.trump).map((x) => x.rank)));
      if (Number.isFinite(lowest)) expect(s.players[s.attacker]!.hand.some((x) => x.suit === s.trump && x.rank === lowest)).toBe(true);
      expect(s.defender).toBe((s.attacker + 1) % 4);
    }
  });

  it('is deterministic for a seed', () => {
    expect(newGame({ playerIds: ['a', 'b'], seed: 7 })).toEqual(newGame({ playerIds: ['a', 'b'], seed: 7 }));
  });

  it('rejects unsupported player counts and rules', () => {
    expect(() => newGame({ playerIds: ['a'], seed: 1 })).toThrow();
    expect(() => newGame({ playerIds: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], seed: 1 })).toThrow();
    expect(() => newGame({ playerIds: ['a', 'b'], seed: 1, rules: { firstBoutLimit: 4 } })).toThrow();
  });
});

describe('Дурак: beating', () => {
  it('higher card of the same suit, or any trump over a plain card', () => {
    expect(beats(c(7, 'spades'), c(9, 'spades'), 'hearts')).toBe(true);
    expect(beats(c(9, 'spades'), c(7, 'spades'), 'hearts')).toBe(false);
    expect(beats(c(14, 'spades'), c(6, 'hearts'), 'hearts')).toBe(true);
    expect(beats(c(10, 'hearts'), c(9, 'hearts'), 'hearts')).toBe(false);
    expect(beats(c(10, 'hearts'), c(11, 'hearts'), 'hearts')).toBe(true);
    expect(beats(c(6, 'hearts'), c(14, 'spades'), 'hearts')).toBe(false);
    expect(beats(c(7, 'spades'), c(13, 'clubs'), 'hearts')).toBe(false);
  });
});

describe('Дурак: bout flow', () => {
  it('only the main attacker opens; throw-ins must match ranks on the table', () => {
    let s = fixture({ hands: [[c(7, 'spades'), c(7, 'clubs'), c(9, 'clubs')], [c(10, 'spades'), c(8, 'clubs'), c(13, 'diamonds')], [c(9, 'diamonds'), c(10, 'clubs')]] });
    expect(() => applyAction(s, { type: 'attack', player: 2, card: c(9, 'diamonds') })).toThrow(DurakError);
    expect(() => applyAction(s, { type: 'attack', player: 1, card: c(8, 'clubs') })).toThrow(DurakError); // defender
    s = applyAction(s, { type: 'attack', player: 0, card: c(7, 'spades') });
    expect(() => applyAction(s, { type: 'attack', player: 0, card: c(9, 'clubs') })).toThrowError(/rank_not_on_table/);
    s = applyAction(s, { type: 'attack', player: 0, card: c(7, 'clubs') });
    s = applyAction(s, { type: 'defend', player: 1, attackIndex: 0, card: c(10, 'spades') });
    // 10 is now on the table, so player 2 may throw in the 10 of clubs
    s = applyAction(s, { type: 'attack', player: 2, card: c(10, 'clubs') });
    expect(s.table.map((t) => t.attack.rank)).toEqual([7, 7, 10]);
  });

  it('rejects defending with a card that does not beat, or from someone else', () => {
    let s = fixture({ hands: [[c(10, 'spades'), c(6, 'clubs')], [c(9, 'spades'), c(6, 'hearts')]] });
    s = applyAction(s, { type: 'attack', player: 0, card: c(10, 'spades') });
    expect(() => applyAction(s, { type: 'defend', player: 1, attackIndex: 0, card: c(9, 'spades') })).toThrowError(/does_not_beat/);
    expect(() => applyAction(s, { type: 'defend', player: 0, attackIndex: 0, card: c(9, 'spades') })).toThrowError(/not_your_turn/);
    expect(() => applyAction(s, { type: 'defend', player: 1, attackIndex: 0, card: c(14, 'hearts') })).toThrowError(/card_not_in_hand/);
    s = applyAction(s, { type: 'defend', player: 1, attackIndex: 0, card: c(6, 'hearts') });
    expect(s.table[0]!.defense).toEqual(c(6, 'hearts'));
  });

  it('successful defence: cards go to the discard, defender attacks next, hands refill attacker-first', () => {
    const deck = [c(6, 'clubs'), c(7, 'clubs'), c(8, 'clubs'), c(14, 'hearts')];
    let s = fixture({ hands: [[c(7, 'spades'), c(9, 'clubs')], [c(9, 'spades'), c(12, 'diamonds')]], deck });
    s = applyAction(s, { type: 'attack', player: 0, card: c(7, 'spades') });
    s = applyAction(s, { type: 'defend', player: 1, attackIndex: 0, card: c(9, 'spades') });
    expect(s.table).toHaveLength(1); // attacker still holds a 9 that could be thrown in
    s = applyAction(s, { type: 'pass', player: 0 });
    expect(s.table).toHaveLength(0);
    expect(s.discardCount).toBe(2);
    expect(s.lastBout).toEqual({ result: 'discarded', defender: 1 });
    expect(s.attacker).toBe(1);
    expect(s.defender).toBe(0);
    // attacker (p0) had 1 card → draws first; defender (p1) had 1 card → draws the rest
    expect(s.players[0]!.hand).toHaveLength(5);
    expect(s.players[1]!.hand).toHaveLength(1 + 0); // deck had only 4 cards, all went to p0
    expect(s.deck).toHaveLength(0);
    expect(countCards(s)).toBe(2 + 5 + 1 + 0);
  });

  it('"беру": attackers may throw in up to the limit, then the defender picks up and is skipped', () => {
    let s = fixture({
      hands: [[c(8, 'spades'), c(8, 'clubs')], [c(6, 'spades'), c(6, 'clubs'), c(6, 'diamonds')], [c(8, 'diamonds'), c(11, 'clubs')]],
      deck: [],
    });
    s = applyAction(s, { type: 'attack', player: 0, card: c(8, 'spades') });
    s = applyAction(s, { type: 'take', player: 1 });
    expect(s.taking).toBe(true);
    s = applyAction(s, { type: 'attack', player: 2, card: c(8, 'diamonds') });
    s = applyAction(s, { type: 'attack', player: 0, card: c(8, 'clubs') });
    // limit = defender hand at bout start (3) → full table ends the bout automatically
    expect(s.table).toHaveLength(0);
    expect(s.players[1]!.hand).toHaveLength(6);
    expect(s.lastBout?.result).toBe('taken');
    expect(s.attacker).toBe(2); // defender skipped
  });

  it('never allows more uncovered cards than the defender holds, and caps the first bout at 5', () => {
    let s = fixture({ hands: [[c(7, 'spades'), c(7, 'clubs'), c(7, 'diamonds')], [c(9, 'spades'), c(9, 'clubs')]] });
    s = applyAction(s, { type: 'attack', player: 0, card: c(7, 'spades') });
    s = applyAction(s, { type: 'attack', player: 0, card: c(7, 'clubs') });
    expect(() => applyAction(s, { type: 'attack', player: 0, card: c(7, 'diamonds') })).toThrow(DurakError);

    // First bout: 5 attack cards max, even though the defender holds 6.
    const atk = [c(6, 'spades'), c(6, 'clubs'), c(6, 'diamonds'), c(6, 'hearts'), c(10, 'spades'), c(10, 'clubs')];
    const def = [c(10, 'diamonds'), c(14, 'spades'), c(14, 'clubs'), c(14, 'diamonds'), c(13, 'spades'), c(13, 'clubs')];
    let f = fixture({ hands: [atk, def], trump: 'hearts', boutNo: 1 });
    expect(f.boutLimit).toBe(5);
    f = applyAction(f, { type: 'attack', player: 0, card: c(6, 'diamonds') });
    f = applyAction(f, { type: 'defend', player: 1, attackIndex: 0, card: c(10, 'diamonds') });
    for (const card of [c(6, 'spades'), c(6, 'clubs'), c(6, 'hearts'), c(10, 'spades')]) f = applyAction(f, { type: 'attack', player: 0, card });
    expect(f.table).toHaveLength(5);
    expect(legalMoves(f, 0).attack).toEqual([]);
    expect(() => applyAction(f, { type: 'attack', player: 0, card: c(10, 'clubs') })).toThrowError(/bout_limit/);
  });

  it('neighbors-only throw-in excludes players across the table', () => {
    const hands = [[c(7, 'spades')], [c(9, 'spades'), c(10, 'spades')], [c(7, 'clubs')], [c(7, 'diamonds')]];
    let s = fixture({ hands, throwIn: 'neighbors' });
    s = applyAction(s, { type: 'attack', player: 0, card: c(7, 'spades') });
    expect(legalMoves(s, 2).attack).toHaveLength(1); // left of defender
    expect(legalMoves(s, 3).attack).toHaveLength(0); // across
  });
});

describe('Дурак: переводной', () => {
  it('transfers with a same-rank card to the next player, who must be able to cover', () => {
    let s = fixture({
      variant: 'perevodnoy',
      hands: [[c(7, 'spades')], [c(7, 'clubs'), c(12, 'hearts')], [c(9, 'spades'), c(9, 'clubs'), c(14, 'diamonds')]],
    });
    s = applyAction(s, { type: 'attack', player: 0, card: c(7, 'spades') });
    expect(legalMoves(s, 1).transfer).toEqual([c(7, 'clubs')]);
    s = applyAction(s, { type: 'transfer', player: 1, card: c(7, 'clubs') });
    expect(s.attacker).toBe(1);
    expect(s.defender).toBe(2);
    expect(s.table).toHaveLength(2);
  });

  it('is not allowed in подкидной, after any defence, or with a different rank', () => {
    const hands = [[c(7, 'spades'), c(7, 'diamonds')], [c(7, 'clubs'), c(8, 'spades'), c(12, 'hearts')], [c(9, 'spades'), c(9, 'clubs'), c(14, 'diamonds')]];
    let p = fixture({ variant: 'podkidnoy', hands });
    p = applyAction(p, { type: 'attack', player: 0, card: c(7, 'spades') });
    expect(() => applyAction(p, { type: 'transfer', player: 1, card: c(7, 'clubs') })).toThrowError(/transfer_not_allowed/);

    let t = fixture({ variant: 'perevodnoy', hands });
    t = applyAction(t, { type: 'attack', player: 0, card: c(7, 'spades') });
    expect(() => applyAction(t, { type: 'transfer', player: 1, card: c(8, 'spades') })).toThrowError(/transfer_not_allowed/);
    t = applyAction(t, { type: 'attack', player: 0, card: c(7, 'diamonds') });
    t = applyAction(t, { type: 'defend', player: 1, attackIndex: 0, card: c(8, 'spades') });
    expect(() => applyAction(t, { type: 'transfer', player: 1, card: c(7, 'clubs') })).toThrowError(/transfer_not_allowed/);
  });

  it('refuses a transfer the next player could not cover', () => {
    let s = fixture({ variant: 'perevodnoy', hands: [[c(7, 'spades'), c(7, 'diamonds')], [c(7, 'clubs'), c(12, 'hearts'), c(13, 'hearts')], [c(9, 'spades'), c(9, 'clubs')]] });
    s = applyAction(s, { type: 'attack', player: 0, card: c(7, 'spades') });
    s = applyAction(s, { type: 'attack', player: 0, card: c(7, 'diamonds') });
    // 3 cards would land on player 2, who holds only 2
    expect(legalMoves(s, 1).transfer).toEqual([]);
  });
});

describe('Дурак: end of game', () => {
  it('last player holding cards is the дурак', () => {
    let s = fixture({ hands: [[c(7, 'spades')], [c(9, 'spades'), c(6, 'clubs')]] });
    s = applyAction(s, { type: 'attack', player: 0, card: c(7, 'spades') });
    s = applyAction(s, { type: 'defend', player: 1, attackIndex: 0, card: c(9, 'spades') });
    // p0 has no cards left and nothing to throw in → bout ends automatically
    expect(s.phase).toBe('finished');
    expect(s.loser).toBe(1);
    expect(s.finishedOrder).toEqual([0]);
    expect(() => applyAction(s, { type: 'pass', player: 1 })).toThrowError(/game_over/);
  });

  it('both players emptying their hands in the same bout is a draw', () => {
    let s = fixture({ hands: [[c(7, 'spades')], [c(9, 'spades')]] });
    s = applyAction(s, { type: 'attack', player: 0, card: c(7, 'spades') });
    s = applyAction(s, { type: 'defend', player: 1, attackIndex: 0, card: c(9, 'spades') });
    expect(s.phase).toBe('finished');
    expect(s.loser).toBeNull();
  });
});

describe('Дурак: views hide opponents\' cards', () => {
  it('exposes only counts for other players', () => {
    const s = newGame({ playerIds: ['a', 'b', 'c'], seed: 3 });
    const v = viewFor(s, 1);
    expect(v.hand).toEqual(s.players[1]!.hand);
    expect(JSON.stringify(v.players)).not.toContain('suit');
    expect(v.players.map((p) => p.cards)).toEqual([6, 6, 6]);
  });
});

describe('Дурак: full games between bots (property test)', () => {
  function play(seed: number, n: number, variant: 'podkidnoy' | 'perevodnoy', levels: ('easy' | 'normal')[]) {
    const rng = createRng(seed * 7919);
    let s = newGame({ playerIds: Array.from({ length: n }, (_, i) => `b${i}`), seed, rules: { variant } });
    let steps = 0;
    while (s.phase === 'playing') {
      expect(countCards(s)).toBe(36);
      let acted = false;
      // Defender first, then attackers in seat order — mirrors the client game loop.
      const order = [s.defender, ...s.players.map((_, i) => i).filter((i) => i !== s.defender)];
      for (const p of order) {
        const a = chooseBotAction(s, p, levels[p % levels.length]!, rng);
        if (a) {
          s = applyAction(s, a); // throws if the bot ever proposes an illegal move
          acted = true;
          break;
        }
      }
      if (!acted) throw new Error(`deadlock at step ${steps}: ${JSON.stringify({ table: s.table, taking: s.taking, passed: s.passed })}`);
      if (++steps > 5000) throw new Error('game did not terminate');
    }
    expect(s.players.filter((p) => !p.out).length).toBeLessThanOrEqual(1);
    return s;
  }

  it('plays 1500 games to completion with legal moves only, conserving all 36 cards', () => {
    let draws = 0;
    for (let seed = 1; seed <= 1500; seed++) {
      const n = 2 + (seed % 5);
      const variant = seed % 2 ? 'podkidnoy' : 'perevodnoy';
      const end = play(seed, n, variant, seed % 3 ? ['normal', 'easy'] : ['normal']);
      if (end.loser === null) draws++;
    }
    expect(draws).toBeLessThan(1500 * 0.2);
  });

  it('every non-finished state offers somebody a legal move', () => {
    const s = newGame({ playerIds: ['a', 'b', 'c'], seed: 11 });
    expect(hasAnyMove(legalMoves(s, s.attacker))).toBe(true);
  });

  it('normal bot beats easy bot more often than not', () => {
    let normalWins = 0;
    const games = 400;
    for (let seed = 1; seed <= games; seed++) {
      const end = play(seed + 10_000, 2, 'podkidnoy', seed % 2 ? ['normal', 'easy'] : ['easy', 'normal']);
      const normalSeat = seed % 2 ? 0 : 1;
      if (end.loser !== null && end.loser !== normalSeat) normalWins++;
    }
    expect(normalWins / games).toBeGreaterThan(0.55);
  });
});
