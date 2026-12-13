/**
 * «108» — a shedding game for 2–6 players with a 36-card deck. Penalty points accumulate over rounds.
 *
 * The variant implemented here (and shown to players in the rules panel):
 *  - Each player gets 5 cards; the top card of the stock is turned up to start the pile (it has no effect).
 *  - Play a card of the same suit or the same rank as the top card. A queen can be played on anything and
 *    its player names the suit to follow.
 *  - 6: the next player draws 1 card and misses the turn. 7: the next player draws 2 and misses the turn.
 *    Ace: the next player misses the turn. 8: whoever played it must cover it with another card at once,
 *    drawing from the stock one card at a time until able to.
 *  - With no playable card you draw one; if it fits you may play it, otherwise the turn passes.
 *    When the stock runs out, the pile except its top card is shuffled into a new stock.
 *  - The round ends when somebody plays their last card (you cannot finish on an 8: it must be covered).
 *    Everybody else adds the points left in hand: 6–10 face value, J 2, Q 3, K 4, A 11.
 *    Finishing on a queen gives the winner −20 (−40 for the queen of spades).
 *  - Exactly 108 resets the score to 0 (`exactReset: 'zero'`) or halves it to 54 (`'half'`).
 *    Going over 108 eliminates the player. The last player left wins the game.
 */
import { createRng, deck36, sameCard, shuffle, type Card, type Suit } from '../cards';

export interface G108Rules {
  handSize: number;
  target: number;
  exactReset: 'zero' | 'half';
}
export const DEFAULT_108_RULES: G108Rules = { handSize: 5, target: 108, exactReset: 'zero' };

export interface G108Player {
  hand: Card[];
  score: number;
  out: boolean;
}

export interface G108RoundResult {
  winner: number;
  added: number[];
  reset: number[];
  eliminated: number[];
}

export interface G108State {
  rules: G108Rules;
  seed: number;
  roundNo: number;
  dealer: number;
  players: G108Player[];
  stock: Card[];
  pile: Card[];
  /** Suit that must be matched (differs from the top card after a queen). */
  suit: Suit;
  turn: number;
  /** The current player put down an 8 and must cover it. */
  mustCover: boolean;
  /** The current player already drew this turn (and may now pass). */
  drew: boolean;
  /** Turns in a row that ended without a card played (guards the rare all-blocked position). */
  idle: number;
  phase: 'playing' | 'roundOver' | 'finished';
  lastEvent: { seat: number; kind: 'drew' | 'skip' | 'suit'; n?: number; suit?: Suit } | null;
  lastRound: G108RoundResult | null;
  /** Every finished round: points added and the running total of each player. */
  log?: { added: number[]; total: number[] }[];
  winner: number | null;
}

export type G108Action =
  | { type: 'play'; player: number; card: Card; suit?: Suit }
  | { type: 'draw'; player: number }
  | { type: 'pass'; player: number }
  | { type: 'nextRound'; player: number };

export class G108Error extends Error {
  constructor(public code: 'not_your_turn' | 'no_such_card' | 'does_not_match' | 'need_suit' | 'must_play' | 'draw_first' | 'already_drew' | 'bad_phase') {
    super(code);
  }
}

export const HAND_POINTS: Record<number, number> = { 6: 6, 7: 7, 8: 8, 9: 9, 10: 10, 11: 2, 12: 3, 13: 4, 14: 11 };
export const handPoints = (hand: Card[]) => hand.reduce((n, c) => n + HAND_POINTS[c.rank]!, 0);

export function matches(s: Pick<G108State, 'pile' | 'suit'>, c: Card): boolean {
  const top = s.pile[s.pile.length - 1]!;
  return c.rank === 12 || c.suit === s.suit || c.rank === top.rank;
}

export function nextActive(s: G108State, from: number): number {
  const n = s.players.length;
  for (let i = 1; i <= n; i++) {
    const j = (from + i) % n;
    if (!s.players[j]!.out) return j;
  }
  return from;
}

export function legalCards(s: G108State, seat: number): Card[] {
  if (s.phase !== 'playing' || s.turn !== seat) return [];
  return s.players[seat]!.hand.filter((c) => matches(s, c));
}

function rngFor(s: { seed: number; roundNo: number }, salt: number) {
  return createRng((s.seed ^ Math.imul(s.roundNo + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0);
}

function dealRound(base: Omit<G108State, 'stock' | 'pile' | 'suit' | 'turn' | 'mustCover' | 'drew' | 'idle' | 'phase' | 'lastEvent'>): G108State {
  const deck = shuffle(deck36(), rngFor(base, 0));
  const players = base.players.map((p) => ({ ...p, hand: [] as Card[] }));
  const active = players.map((p, i) => (p.out ? -1 : i)).filter((i) => i >= 0);
  for (let r = 0; r < base.rules.handSize; r++) for (const i of active) players[i]!.hand.push(deck.pop()!);
  const start = deck.pop()!;
  const s: G108State = {
    ...base,
    players,
    stock: deck,
    pile: [start],
    suit: start.suit,
    turn: base.dealer,
    mustCover: false,
    drew: false,
    idle: 0,
    phase: 'playing',
    lastEvent: null,
  };
  s.turn = nextActive(s, base.dealer);
  return s;
}

export function newGame(opts: { players: number; seed: number; rules?: Partial<G108Rules> }): G108State {
  if (opts.players < 2 || opts.players > 6) throw new Error('108 is played by 2–6 players');
  const rules = { ...DEFAULT_108_RULES, ...opts.rules };
  const dealer = Math.floor(createRng(opts.seed)() * opts.players);
  return dealRound({
    rules,
    seed: opts.seed,
    roundNo: 0,
    dealer,
    players: Array.from({ length: opts.players }, () => ({ hand: [], score: 0, out: false })),
    lastRound: null,
    log: [],
    winner: null,
  });
}

/** Draws up to n cards for a seat, recycling the pile into the stock when needed. Mutates the draft. */
function drawInto(s: G108State, seat: number, n: number, salt: number): number {
  let got = 0;
  for (let i = 0; i < n; i++) {
    if (s.stock.length === 0) {
      if (s.pile.length <= 1) break;
      const top = s.pile[s.pile.length - 1]!;
      s.stock = shuffle(s.pile.slice(0, -1), rngFor(s, salt + i + 1));
      s.pile = [top];
    }
    s.players[seat]!.hand.push(s.stock.pop()!);
    got++;
  }
  return got;
}

const clone = (s: G108State): G108State => ({
  ...s,
  players: s.players.map((p) => ({ ...p, hand: p.hand.slice() })),
  stock: s.stock.slice(),
  pile: s.pile.slice(),
});

export function applyAction(prev: G108State, a: G108Action): G108State {
  if (a.type === 'nextRound') {
    if (prev.phase !== 'roundOver') throw new G108Error('bad_phase');
    const base = clone(prev);
    return dealRound({ ...base, roundNo: prev.roundNo + 1, dealer: nextActive(prev, prev.dealer) });
  }
  if (prev.phase !== 'playing') throw new G108Error('bad_phase');
  if (a.player !== prev.turn) throw new G108Error('not_your_turn');
  const s = clone(prev);
  const me = s.players[a.player]!;
  const salt = s.pile.length * 131 + s.stock.length * 7 + me.hand.length;

  if (a.type === 'draw') {
    if (legalCards(prev, a.player).length) throw new G108Error('must_play');
    if (prev.drew && !prev.mustCover) throw new G108Error('already_drew');
    const got = drawInto(s, a.player, 1, salt);
    s.drew = true;
    s.lastEvent = { seat: a.player, kind: 'drew', n: got };
    // Nothing left to draw at all: the turn passes (or the 8 stays uncovered).
    if (got === 0) return endTurn(s, a.player);
    return s;
  }

  if (a.type === 'pass') {
    if (!prev.drew || prev.mustCover) throw new G108Error('draw_first');
    return endTurn(s, a.player);
  }

  // play
  const idx = me.hand.findIndex((c) => sameCard(c, a.card));
  if (idx < 0) throw new G108Error('no_such_card');
  if (!matches(s, a.card)) throw new G108Error('does_not_match');
  if (a.card.rank === 12 && !a.suit) throw new G108Error('need_suit');
  me.hand.splice(idx, 1);
  s.pile.push(a.card);
  s.suit = a.card.rank === 12 ? a.suit! : a.card.suit;
  s.drew = false;
  s.idle = 0;
  s.lastEvent = a.card.rank === 12 ? { seat: a.player, kind: 'suit', suit: s.suit } : null;

  if (a.card.rank === 8) {
    s.mustCover = true; // same player continues
    return s;
  }
  s.mustCover = false;
  const victim = nextActive(s, a.player);
  let turn = victim;
  if (a.card.rank === 6 || a.card.rank === 7) {
    const got = drawInto(s, victim, a.card.rank === 6 ? 1 : 2, salt);
    s.lastEvent = { seat: victim, kind: 'drew', n: got };
    turn = nextActive(s, victim);
  } else if (a.card.rank === 14) {
    s.lastEvent = { seat: victim, kind: 'skip' };
    turn = nextActive(s, victim);
  }
  if (me.hand.length === 0) return scoreRound(s, a.player, a.card);
  s.turn = turn;
  return s;
}

function endTurn(s: G108State, seat: number): G108State {
  s.drew = false;
  s.mustCover = false;
  s.idle += 1;
  const active = s.players.filter((p) => !p.out).length;
  if (s.idle >= active * 2 && s.stock.length === 0) {
    // Nobody can play and nothing is left to draw: the round ends, the lightest hand wins it.
    const best = s.players.reduce((b, p, i) => (!p.out && (b < 0 || handPoints(p.hand) < handPoints(s.players[b]!.hand)) ? i : b), -1);
    return scoreRound(s, best, null);
  }
  s.turn = nextActive(s, seat);
  return s;
}

function scoreRound(s: G108State, winner: number, lastCard: Card | null): G108State {
  const added = s.players.map((p, i) => {
    if (p.out) return 0;
    if (i === winner) return !lastCard ? 0 : lastCard.rank === 12 ? (lastCard.suit === 'spades' ? -40 : -20) : 0;
    return handPoints(p.hand);
  });
  const reset: number[] = [];
  const eliminated: number[] = [];
  s.players.forEach((p, i) => {
    if (p.out) return;
    p.score += added[i]!;
    if (p.score === s.rules.target) {
      p.score = s.rules.exactReset === 'zero' ? 0 : Math.floor(s.rules.target / 2);
      reset.push(i);
    } else if (p.score > s.rules.target) {
      p.out = true;
      eliminated.push(i);
    }
  });
  const alive = s.players.map((p, i) => (p.out ? -1 : i)).filter((i) => i >= 0);
  s.lastRound = { winner, added, reset, eliminated };
  s.log = [...(s.log ?? []), { added, total: s.players.map((p) => p.score) }];
  s.mustCover = false;
  s.drew = false;
  if (alive.length <= 1) {
    s.phase = 'finished';
    // If everyone left went out together, the lowest score wins.
    s.winner = alive[0] ?? s.players.reduce((b, p, i) => (p.score < s.players[b]!.score ? i : b), 0);
  } else {
    s.phase = 'roundOver';
  }
  return s;
}

export interface G108View extends Omit<G108State, 'players' | 'stock' | 'seed'> {
  hand: Card[];
  players: { cards: number; score: number; out: boolean }[];
  stockCount: number;
  top: Card;
  legal: Card[];
  canDraw: boolean;
  canPass: boolean;
}

export function viewFor(s: G108State, seat: number): G108View {
  const { players, stock, seed: _seed, ...rest } = s;
  const legal = legalCards(s, seat);
  const myTurn = s.phase === 'playing' && s.turn === seat;
  return {
    ...rest,
    hand: players[seat]!.hand.slice(),
    players: players.map((p) => ({ cards: p.hand.length, score: p.score, out: p.out })),
    stockCount: stock.length,
    top: s.pile[s.pile.length - 1]!,
    legal,
    canDraw: myTurn && legal.length === 0 && (!s.drew || s.mustCover),
    canPass: myTurn && s.drew && !s.mustCover,
  };
}
