import { describe, expect, it } from 'vitest';
import { createRng, g108, kozel, thousand, type Card } from '@card-arena/game-engines';

const c = (rank: number, suit: Card['suit']): Card => ({ rank: rank as Card['rank'], suit });

describe('Козёл', () => {
  const st = (over: Partial<kozel.KozelState>): kozel.KozelState => ({ ...kozel.newGame({ seed: 7 }), ...over });

  it('deals 4 cards each, 20 in the stock; the face-up trump sets the trump suit', () => {
    const s = kozel.newGame({ seed: 1 });
    expect(s.hands.map((h) => h.length)).toEqual([4, 4, 4, 4]);
    expect(s.stock).toHaveLength(20);
    expect(s.trump).toBe(kozel.openTrump(s)!.suit);
    expect(new Set([...s.hands.flat(), ...s.stock].map((x) => `${x.rank}${x.suit}`)).size).toBe(36);
  });

  it('beats card for card: higher of the suit or a trump; A > 10 > K', () => {
    const t = 'clubs';
    expect(kozel.beatsCard(c(10, 'hearts'), c(13, 'hearts'), t)).toBe(true);
    expect(kozel.beatsCard(c(13, 'hearts'), c(10, 'hearts'), t)).toBe(false);
    expect(kozel.beatsCard(c(6, 'clubs'), c(14, 'hearts'), t)).toBe(true);
    expect(kozel.beatsCard(c(14, 'spades'), c(6, 'hearts'), t)).toBe(false);
    expect(kozel.beatsSet([c(6, 'clubs'), c(14, 'hearts')], [c(10, 'hearts'), c(9, 'hearts')], t)).toBe(true);
    expect(kozel.beatsSet([c(11, 'hearts'), c(14, 'hearts')], [c(10, 'hearts'), c(9, 'hearts')], t)).toBe(true);
    expect(kozel.beatsSet([c(9, 'hearts'), c(14, 'hearts')], [c(10, 'hearts'), c(13, 'hearts')], t)).toBe(false);
  });

  it('plays the example round: P1 leads, P2 gives up, P3 beats, P4 gives up → P3 takes all and leads', () => {
    let s = st({
      trump: 'clubs',
      leader: 0,
      turn: 0,
      hands: [
        [c(10, 'hearts'), c(6, 'spades'), c(7, 'spades'), c(8, 'spades')],
        [c(6, 'hearts'), c(7, 'diamonds'), c(8, 'diamonds'), c(9, 'diamonds')],
        [c(14, 'hearts'), c(6, 'diamonds'), c(9, 'spades'), c(10, 'spades')],
        [c(13, 'hearts'), c(11, 'diamonds'), c(12, 'diamonds'), c(13, 'diamonds')],
      ],
    });
    s = kozel.applyAction(s, { type: 'lead', player: 0, cards: [c(10, 'hearts')] });
    expect(() => kozel.applyAction(s, { type: 'beat', player: 1, cards: [c(6, 'hearts')] })).toThrow(kozel.KozelError);
    s = kozel.applyAction(s, { type: 'discard', player: 1, cards: [c(7, 'diamonds')] });
    s = kozel.applyAction(s, { type: 'beat', player: 2, cards: [c(14, 'hearts')] });
    expect(() => kozel.applyAction(s, { type: 'beat', player: 3, cards: [c(13, 'hearts')] })).toThrow(kozel.KozelError);
    s = kozel.applyAction(s, { type: 'discard', player: 3, cards: [c(13, 'diamonds')] });
    expect(s.leader).toBe(2);
    expect(s.points).toEqual([10 + 11 + 4, 0]);
    expect(s.hands.map((h) => h.length)).toEqual([4, 4, 4, 4]); // refilled from the stock
    expect(s.stock).toHaveLength(16);
  });

  it('several cards must be of one suit and every answer has the same count', () => {
    const s = st({ trump: 'clubs', leader: 0, turn: 0, hands: [[c(6, 'hearts'), c(7, 'hearts'), c(8, 'spades'), c(9, 'spades')], [c(6, 'clubs'), c(7, 'clubs'), c(8, 'diamonds'), c(9, 'diamonds')], [c(10, 'diamonds'), c(11, 'diamonds'), c(12, 'diamonds'), c(13, 'diamonds')], [c(14, 'diamonds'), c(10, 'spades'), c(11, 'spades'), c(12, 'spades')]] });
    expect(() => kozel.applyAction(s, { type: 'lead', player: 0, cards: [c(6, 'hearts'), c(8, 'spades')] })).toThrow(kozel.KozelError);
    const l = kozel.applyAction(s, { type: 'lead', player: 0, cards: [c(6, 'hearts'), c(7, 'hearts')] });
    expect(() => kozel.applyAction(l, { type: 'discard', player: 1, cards: [c(8, 'diamonds')] })).toThrow(kozel.KozelError);
    const b = kozel.applyAction(l, { type: 'beat', player: 1, cards: [c(6, 'clubs'), c(7, 'clubs')] });
    expect(b.winning).toBe(1);
  });

  it('four of a suit may be led out of turn; the earlier player in turn order has priority', () => {
    const four = (suit: Card['suit']) => [c(6, suit), c(7, suit), c(8, suit), c(9, suit)];
    const s = st({ leader: 0, turn: 0, hands: [[c(14, 'hearts'), c(6, 'clubs'), c(7, 'clubs'), c(8, 'hearts')], four('spades'), [c(10, 'hearts'), c(10, 'clubs'), c(11, 'hearts'), c(12, 'hearts')], four('diamonds')] });
    expect(kozel.outOfTurnClaimant(s)).toBe(1);
    expect(() => kozel.applyAction(s, { type: 'lead', player: 3, cards: four('diamonds') })).toThrow(kozel.KozelError);
    const r = kozel.applyAction(s, { type: 'lead', player: 1, cards: four('spades') });
    expect(r.leader).toBe(1);
    expect(r.turn).toBe(2);
  });

  it('after the face-up trump is drawn, the hidden bottom card becomes the trump', () => {
    const s = st({
      trump: 'clubs',
      leader: 0,
      turn: 0,
      hands: [[c(6, 'hearts')], [c(7, 'hearts')], [c(8, 'hearts')], [c(9, 'hearts')]],
      stock: [c(10, 'spades'), c(11, 'spades'), c(14, 'clubs'), c(6, 'diamonds')],
    });
    let x = s;
    x = kozel.applyAction(x, { type: 'lead', player: 0, cards: [c(6, 'hearts')] });
    for (const p of [1, 2, 3]) x = kozel.applyAction(x, { type: 'beat', player: p, cards: [x.hands[p]![0]!] });
    expect(x.trump).toBe('diamonds');
    expect(x.hiddenTrumpSuit).toBe('diamonds');
    expect(x.leader).toBe(3);
    expect(x.hands[2]!.some((h) => h.rank === 6 && h.suit === 'diamonds')).toBe(true);
  });

  it('bots play full games: 120 points, 61 wins, last taker leads the next game', () => {
    let wins = 0;
    for (let g = 0; g < 400; g++) {
      let s = kozel.newGame({ seed: g });
      const rng = createRng(g + 99);
      let steps = 0;
      while (s.phase === 'playing') {
        const actor = s.plays.length ? s.turn : (kozel.outOfTurnClaimant(s) ?? s.leader);
        const a = kozel.chooseBotAction(s, actor, actor % 2 ? 'easy' : 'normal', rng)!;
        expect(a).not.toBeNull();
        s = kozel.applyAction(s, a);
        expect(++steps).toBeLessThan(200);
      }
      expect(s.points[0] + s.points[1]).toBe(120);
      if (s.result!.winner === 0) wins++;
      const n = kozel.applyAction(s, { type: 'nextGame', player: 0 });
      expect(n.leader).toBe(s.result!.lastTaker);
      expect(n.series.wins[0] + n.series.wins[1] + n.series.draws).toBe(1);
    }
    expect(wins / 400).toBeGreaterThan(0.55);
  });

  it('penalty for the losing side: 30+ → 2, 1–29 → 4, 0 → 6', () => {
    expect(kozel.penaltyFor(59)).toBe(2);
    expect(kozel.penaltyFor(30)).toBe(2);
    expect(kozel.penaltyFor(29)).toBe(4);
    expect(kozel.penaltyFor(1)).toBe(4);
    expect(kozel.penaltyFor(0)).toBe(6);
  });

  const playGame = (s: kozel.KozelState, rng: () => number) => {
    let steps = 0;
    while (s.phase === 'playing') {
      const actor = s.plays.length ? s.turn : (kozel.outOfTurnClaimant(s) ?? s.leader);
      s = kozel.applyAction(s, kozel.chooseBotAction(s, actor, 'normal', rng)!);
      expect(++steps).toBeLessThan(300);
    }
    return s;
  };

  for (const players of [2, 4]) {
    it(`${players} players: a match runs game after game until one side reaches −12`, () => {
      for (let m = 0; m < 60; m++) {
        let s = kozel.newGame({ seed: 1000 + m, players });
        expect(s.hands).toHaveLength(players);
        expect(s.stock).toHaveLength(36 - 4 * players);
        const rng = createRng(m);
        let games = 0;
        for (;;) {
          const before = s.penalties.slice();
          s = playGame(s, rng);
          games++;
          expect(s.points[0] + s.points[1]).toBe(120);
          const r = s.result!;
          if (r.winner === null) expect(r.penalty).toEqual([0, 0]);
          else expect(r.penalty[1 - r.winner]).toBe(kozel.penaltyFor(r.points[1 - r.winner]));
          expect(s.penalties).toEqual([before[0]! + r.penalty[0], before[1]! + r.penalty[1]]);
          if (s.matchLoser !== null) break;
          s = kozel.applyAction(s, { type: 'nextGame', player: 0 });
          expect(games).toBeLessThan(40);
        }
        expect(s.penalties[s.matchLoser]).toBeGreaterThanOrEqual(12);
        // The score sheet has every game, and its penalties add up to the totals.
        expect(s.log).toHaveLength(games);
        expect(s.log!.reduce((k, g) => k + g.penalty[0], 0)).toBe(s.penalties[0]);
        expect(s.log!.reduce((k, g) => k + g.penalty[1], 0)).toBe(s.penalties[1]);
        expect(() => kozel.applyAction(s, { type: 'nextGame', player: 0 })).toThrow();
      }
    });
  }
});

describe('108', () => {
  const base = (over: Partial<g108.G108State>): g108.G108State => ({ ...g108.newGame({ players: 3, seed: 5 }), ...over });

  it('deals 5 cards each and turns up a start card', () => {
    const s = g108.newGame({ players: 4, seed: 1 });
    expect(s.players.map((p) => p.hand.length)).toEqual([5, 5, 5, 5]);
    expect(s.pile).toHaveLength(1);
    expect(s.stock).toHaveLength(36 - 21);
  });

  it('matches by suit or rank, queen is wild and names a suit', () => {
    const s = base({ pile: [c(9, 'hearts')], suit: 'hearts', turn: 0 });
    s.players[0]!.hand = [c(9, 'spades'), c(6, 'hearts'), c(12, 'clubs'), c(10, 'diamonds')];
    expect(g108.legalCards(s, 0)).toHaveLength(3);
    expect(() => g108.applyAction(s, { type: 'play', player: 0, card: c(12, 'clubs') })).toThrow(g108.G108Error);
    const after = g108.applyAction(s, { type: 'play', player: 0, card: c(12, 'clubs'), suit: 'diamonds' });
    expect(after.suit).toBe('diamonds');
    expect(after.turn).toBe(1);
  });

  it('6 and 7 make the next player draw and skip; ace skips; 8 must be covered', () => {
    const s = base({ pile: [c(9, 'hearts')], suit: 'hearts', turn: 0 });
    s.players[0]!.hand = [c(6, 'hearts'), c(7, 'hearts'), c(14, 'hearts'), c(8, 'hearts'), c(10, 'spades')];
    const n1 = s.players[1]!.hand.length;
    const a6 = g108.applyAction(s, { type: 'play', player: 0, card: c(6, 'hearts') });
    expect(a6.players[1]!.hand).toHaveLength(n1 + 1);
    expect(a6.turn).toBe(2);
    const a7 = g108.applyAction(s, { type: 'play', player: 0, card: c(7, 'hearts') });
    expect(a7.players[1]!.hand).toHaveLength(n1 + 2);
    expect(a7.turn).toBe(2);
    expect(g108.applyAction(s, { type: 'play', player: 0, card: c(14, 'hearts') }).turn).toBe(2);
    const a8 = g108.applyAction(s, { type: 'play', player: 0, card: c(8, 'hearts') });
    expect(a8.turn).toBe(0);
    expect(a8.mustCover).toBe(true);
    // Cover with 10♠? Not matching hearts or 8 → refused.
    expect(() => g108.applyAction(a8, { type: 'play', player: 0, card: c(10, 'spades') })).toThrow(g108.G108Error);
  });

  it('draw once, then pass; drawing with a playable card is refused', () => {
    const s = base({ pile: [c(9, 'hearts')], suit: 'hearts', turn: 0 });
    s.players[0]!.hand = [c(10, 'spades')];
    s.stock = [c(6, 'clubs')];
    const d = g108.applyAction(s, { type: 'draw', player: 0 });
    expect(d.players[0]!.hand).toHaveLength(2);
    expect(() => g108.applyAction(d, { type: 'draw', player: 0 })).toThrow(g108.G108Error);
    expect(g108.applyAction(d, { type: 'pass', player: 0 }).turn).toBe(1);
    const s2 = base({ pile: [c(9, 'hearts')], suit: 'hearts', turn: 0 });
    s2.players[0]!.hand = [c(10, 'hearts')];
    expect(() => g108.applyAction(s2, { type: 'draw', player: 0 })).toThrow(g108.G108Error);
  });

  it('scores the round: hand points, queen finish bonus, exact 108 reset, elimination', () => {
    const s = base({ pile: [c(9, 'hearts')], suit: 'hearts', turn: 0 });
    s.players[0]!.hand = [c(12, 'spades')];
    s.players[0]!.score = 50;
    s.players[1]!.hand = [c(14, 'clubs'), c(10, 'clubs')]; // 21
    s.players[1]!.score = 87; // → 108 → 0
    s.players[2]!.hand = [c(13, 'clubs')]; // 4
    s.players[2]!.score = 105; // → 109 → out
    const r = g108.applyAction(s, { type: 'play', player: 0, card: c(12, 'spades'), suit: 'clubs' });
    expect(r.players.map((p) => p.score)).toEqual([10, 0, 109]);
    expect(r.players[2]!.out).toBe(true);
    expect(r.phase).toBe('roundOver');
    expect(r.lastRound!.reset).toEqual([1]);
  });

  it('bots finish games for 2–6 players and the deck is conserved', () => {
    for (let g = 0; g < 300; g++) {
      const n = 2 + (g % 5);
      let s = g108.newGame({ players: n, seed: g * 7 + 1, rules: { exactReset: g % 2 ? 'half' : 'zero' } });
      const rng = createRng(g);
      let steps = 0;
      while (s.phase !== 'finished') {
        if (s.phase === 'roundOver') {
          s = g108.applyAction(s, { type: 'nextRound', player: 0 });
          continue;
        }
        const a = g108.chooseBotAction(s, s.turn, g % 3 ? 'normal' : 'easy', rng)!;
        s = g108.applyAction(s, a);
        if (s.phase === 'playing') {
          const total = s.stock.length + s.pile.length + s.players.reduce((k, p) => k + p.hand.length, 0);
          expect(total).toBe(36);
        }
        expect(++steps).toBeLessThan(60000);
      }
      expect(s.winner).not.toBeNull();
      expect(s.log!.at(-1)!.total).toEqual(s.players.map((p) => p.score));
      expect(s.log).toHaveLength(s.roundNo + 1);
    }
  });
});

describe('Тысяча', () => {
  it('deals 7+7+7+3 for three players and 10+10+4 for two; the dealer sits out with four', () => {
    const s3 = thousand.newGame({ players: 3, seed: 1 });
    expect(s3.players.map((p) => p.hand.length)).toEqual([7, 7, 7]);
    expect(s3.prikup).toHaveLength(3);
    const s2 = thousand.newGame({ players: 2, seed: 1 });
    expect(s2.players.map((p) => p.hand.length)).toEqual([10, 10]);
    expect(s2.prikup).toHaveLength(4);
    const s4 = thousand.newGame({ players: 4, seed: 1 });
    expect(s4.players[s4.dealer]!.hand).toHaveLength(0);
    expect(s4.active).not.toContain(s4.dealer);
  });

  it('bidding: steps, the 120 cap without a marriage, passes are final', () => {
    const s = thousand.newGame({ players: 3, seed: 4 });
    const p = s.turn;
    s.players[p]!.hand = [c(9, 'spades'), c(10, 'spades'), c(14, 'spades'), c(9, 'clubs'), c(10, 'clubs'), c(14, 'clubs'), c(11, 'hearts')];
    expect(() => thousand.applyAction(s, { type: 'bid', player: p, amount: 103 })).toThrow(thousand.ThousandError);
    expect(() => thousand.applyAction(s, { type: 'bid', player: p, amount: 125 })).toThrow(thousand.ThousandError);
    const b = thousand.applyAction(s, { type: 'bid', player: p, amount: 120 });
    expect(b.bid).toBe(120);
    const q = thousand.applyAction(b, { type: 'pass', player: b.turn });
    // Third player passes too → the 120 bidder becomes declarer and holds 10 cards.
    const done = thousand.applyAction(q, { type: 'pass', player: q.turn });
    expect(done.phase).toBe('prikup');
    expect(done.declarer).toBe(p);
    expect(done.players[p]!.hand).toHaveLength(10);
  });

  it('marriage is declared when leading K or Q of a pair after winning a trick', () => {
    const s = thousand.newGame({ players: 3, seed: 9 });
    const st: thousand.ThousandState = {
      ...s,
      phase: 'playing',
      turn: 0,
      declarer: 0,
      tricksWon: [1, 0, 0],
      trick: [],
    };
    st.players[0]!.hand = [c(13, 'hearts'), c(12, 'hearts'), c(9, 'clubs')];
    expect(thousand.declaresMarriage(st, 0, c(13, 'hearts'))).toBe(true);
    const after = thousand.applyAction(st, { type: 'play', player: 0, card: c(13, 'hearts') });
    expect(after.trump).toBe('hearts');
    expect(after.taken[0]).toBe(st.taken[0]! + 100);
    expect(thousand.declaresMarriage({ ...st, tricksWon: [0, 0, 0] }, 0, c(13, 'hearts'))).toBe(false);
  });

  it('must trump when void in the led suit once a trump exists', () => {
    const s = thousand.newGame({ players: 3, seed: 10 });
    const st: thousand.ThousandState = { ...s, phase: 'playing', turn: 1, trump: 'diamonds', trick: [{ seat: 0, card: c(9, 'spades') }] };
    st.players[1]!.hand = [c(14, 'clubs'), c(9, 'diamonds')];
    expect(thousand.legalCards(st, 1)).toEqual([c(9, 'diamonds')]);
    expect(thousand.trickWinner([{ seat: 0, card: c(14, 'spades') }, { seat: 1, card: c(9, 'diamonds') }], 'diamonds')).toBe(1);
    expect(thousand.trickWinner([{ seat: 0, card: c(13, 'spades') }, { seat: 1, card: c(10, 'spades') }], null)).toBe(1);
  });

  it('bots play complete games for 2–4 players; every deal sums to 120 card points', () => {
    for (let g = 0; g < 150; g++) {
      const n = 2 + (g % 3);
      let s = thousand.newGame({ players: n, seed: g + 1000, rules: { bidStep: g % 2 ? 10 : 5, dump555: g % 4 === 0 } });
      const rng = createRng(g);
      let steps = 0;
      while (s.phase !== 'finished') {
        if (s.phase === 'dealOver') {
          s = thousand.applyAction(s, { type: 'nextDeal', player: 0 });
          continue;
        }
        const a = thousand.chooseBotAction(s, s.turn, g % 3 ? 'normal' : 'easy', rng)!;
        expect(a).not.toBeNull();
        s = thousand.applyAction(s, a);
        if (s.phase === 'dealOver' || s.phase === 'finished') {
          const marr = s.marriages.reduce((k, m) => k + thousand.MARRIAGE[m.suit], 0);
          expect(s.lastDeal!.points.reduce((k, x) => k + x, 0)).toBe(120 + marr);
        }
        expect(++steps).toBeLessThan(200000);
      }
      expect(s.players[s.winner!]!.score).toBeGreaterThanOrEqual(1000);
      expect(s.log).toHaveLength(s.dealNo + 1);
      expect(s.log!.at(-1)!.total).toEqual(s.players.map((p) => p.score));
      for (let i = 0; i < n; i++) expect(s.log!.reduce((k, d) => k + d.delta[i]!, 0)).toBe(s.players[i]!.score);
    }
  });
});

describe('points stay hidden until the end', () => {
  it('Козёл: the view shows card points only when the game is over', () => {
    let s = kozel.newGame({ seed: 5, players: 4 });
    const rng = createRng(5);
    let sawPoints = false;
    while (s.phase !== 'over') {
      const seat = s.turn;
      s = kozel.applyAction(s, kozel.chooseBotAction(s, seat, 'normal', rng)!);
      if (s.phase === 'playing') {
        if (s.points[0] + s.points[1] > 0) sawPoints = true;
        expect(kozel.viewFor(s, 0).points).toEqual([0, 0]);
      }
    }
    expect(sawPoints).toBe(true);
    expect(kozel.viewFor(s, 0).points).toEqual(s.points);
  });
  it('Тысяча: points taken in tricks are shown only after the deal', () => {
    let s = thousand.newGame({ players: 3, seed: 9 });
    const rng = createRng(9);
    while (s.phase !== 'dealOver' && s.phase !== 'finished') {
      s = thousand.applyAction(s, thousand.chooseBotAction(s, s.turn, 'normal', rng)!);
      if (s.phase === 'playing') expect(thousand.viewFor(s, 0).taken.every((x) => x === 0)).toBe(true);
    }
    expect(thousand.viewFor(s, 0).taken).toEqual(s.taken);
  });
});
