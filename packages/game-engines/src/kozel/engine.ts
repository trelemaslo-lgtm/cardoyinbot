/**
 * Козёл — 4 players in two fixed teams (seats 0+2 vs 1+3), 36 cards, 9 cards each, no stock.
 *
 * The variant implemented here (and shown to players in the rules panel):
 *  - All four jacks are permanent top trumps: J♣ > J♠ > J♥ > J♦. A jack belongs to the trump suit,
 *    never to its printed suit.
 *  - The trump suit is clubs in every deal (`trumpMode: 'clubs'`), or the suit of the last card dealt to
 *    the dealer (`trumpMode: 'dealt'`).
 *  - Order inside a suit: A > 10 > K > Q > 9 > 8 > 7 > 6.
 *  - Card points: A 11, 10 10, K 4, Q 3, J 2, 9–6 0 (120 in the deck).
 *  - Follow suit if you can (trump counts as one suit). Without the led suit you may play any card, or,
 *    with `mustTrump`, you must play a trump if you have one.
 *  - A team with 61+ wins the deal. The losing team gets penalty points ("глаза"): 2 normally, 4 if it
 *    scored 30 or less, 6 if it took no trick. 60:60 is "яйца": nobody scores and the next deal's
 *    penalty is increased by 2.
 *  - The first team to collect `target` (12) penalty points loses the game ("козлы").
 */
import { createRng, deck36, sameCard, shuffle, type Card, type Suit } from '../cards';

export interface KozelRules {
  trumpMode: 'clubs' | 'dealt';
  mustTrump: boolean;
  target: number;
}
export const DEFAULT_KOZEL_RULES: KozelRules = { trumpMode: 'clubs', mustTrump: false, target: 12 };

export type Team = 0 | 1;
export const teamOf = (seat: number): Team => (seat % 2) as Team;

export interface KozelDealResult {
  points: [number, number];
  tricks: [number, number];
  penalty: [number, number];
  eggs: boolean;
}

export interface KozelState {
  rules: KozelRules;
  seed: number;
  dealNo: number;
  dealer: number;
  hands: Card[][];
  trump: Suit;
  /** Card shown to everyone when trumpMode is 'dealt'. */
  trumpCard: Card | null;
  trick: { seat: number; card: Card }[];
  lastTrick: { seat: number; card: Card }[] | null;
  lastTrickWinner: number | null;
  turn: number;
  points: [number, number];
  tricks: [number, number];
  penalties: [number, number];
  eggsCarry: number;
  phase: 'playing' | 'dealOver' | 'finished';
  lastDeal: KozelDealResult | null;
  /** Losing team once the game is finished. */
  loser: Team | null;
}

export type KozelAction = { type: 'play'; player: number; card: Card } | { type: 'nextDeal'; player: number };

export class KozelError extends Error {
  constructor(public code: 'not_your_turn' | 'no_such_card' | 'must_follow' | 'must_trump' | 'bad_phase') {
    super(code);
  }
}

export const CARD_POINTS: Record<number, number> = { 14: 11, 10: 10, 13: 4, 12: 3, 11: 2 };
export const points = (c: Card) => CARD_POINTS[c.rank] ?? 0;

const PLAIN_ORDER: Record<number, number> = { 6: 0, 7: 1, 8: 2, 9: 3, 12: 4, 13: 5, 10: 6, 14: 7 };
const JACK_ORDER: Record<Suit, number> = { diamonds: 0, hearts: 1, spades: 2, clubs: 3 };

export const isTrump = (c: Card, trump: Suit) => c.rank === 11 || c.suit === trump;
/** The suit a card follows: 'trump' for every trump including the jacks. */
export const effSuit = (c: Card, trump: Suit): Suit | 'trump' => (isTrump(c, trump) ? 'trump' : c.suit);

/** Strength used to compare two cards that are both trumps or both of the same plain suit. */
export function power(c: Card, trump: Suit): number {
  if (c.rank === 11) return 100 + JACK_ORDER[c.suit];
  return (isTrump(c, trump) ? 50 : 0) + PLAIN_ORDER[c.rank]!;
}

export function trickWinner(trick: { seat: number; card: Card }[], trump: Suit): number {
  const led = effSuit(trick[0]!.card, trump);
  let best = trick[0]!;
  for (const t of trick.slice(1)) {
    const s = effSuit(t.card, trump);
    const bs = effSuit(best.card, trump);
    if (s === 'trump' && bs !== 'trump') best = t;
    else if (s === bs && (s === led || s === 'trump') && power(t.card, trump) > power(best.card, trump)) best = t;
  }
  return best.seat;
}

export function legalCards(s: KozelState, seat: number): Card[] {
  if (s.phase !== 'playing' || s.turn !== seat) return [];
  const hand = s.hands[seat]!;
  if (s.trick.length === 0) return hand.slice();
  const led = effSuit(s.trick[0]!.card, s.trump);
  const follow = hand.filter((c) => effSuit(c, s.trump) === led);
  if (follow.length) return follow;
  if (s.rules.mustTrump) {
    const trumps = hand.filter((c) => isTrump(c, s.trump));
    if (trumps.length) return trumps;
  }
  return hand.slice();
}

function deal(rules: KozelRules, seed: number, dealNo: number, dealer: number, penalties: [number, number], eggsCarry: number): KozelState {
  const rng = createRng((seed ^ Math.imul(dealNo + 1, 0x9e3779b1)) >>> 0);
  const deck = shuffle(deck36(), rng);
  const hands: Card[][] = [[], [], [], []];
  // Dealt one by one starting left of the dealer, so the dealer receives the very last card.
  for (let i = 0; i < 36; i++) hands[(dealer + 1 + i) % 4]!.push(deck[i]!);
  const trumpCard = rules.trumpMode === 'dealt' ? deck[35]! : null;
  return {
    rules,
    seed,
    dealNo,
    dealer,
    hands,
    trump: trumpCard ? trumpCard.suit : 'clubs',
    trumpCard,
    trick: [],
    lastTrick: null,
    lastTrickWinner: null,
    turn: (dealer + 1) % 4,
    points: [0, 0],
    tricks: [0, 0],
    penalties,
    eggsCarry,
    phase: 'playing',
    lastDeal: null,
    loser: null,
  };
}

export function newGame(opts: { seed: number; rules?: Partial<KozelRules> }): KozelState {
  const rules = { ...DEFAULT_KOZEL_RULES, ...opts.rules };
  const dealer = Math.floor(createRng(opts.seed)() * 4);
  return deal(rules, opts.seed, 0, dealer, [0, 0], 0);
}

export function applyAction(s: KozelState, a: KozelAction): KozelState {
  if (a.type === 'nextDeal') {
    if (s.phase !== 'dealOver') throw new KozelError('bad_phase');
    return deal(s.rules, s.seed, s.dealNo + 1, (s.dealer + 1) % 4, s.penalties, s.eggsCarry);
  }
  if (s.phase !== 'playing') throw new KozelError('bad_phase');
  if (a.player !== s.turn) throw new KozelError('not_your_turn');
  const hand = s.hands[a.player]!;
  if (!hand.some((c) => sameCard(c, a.card))) throw new KozelError('no_such_card');
  if (!legalCards(s, a.player).some((c) => sameCard(c, a.card))) {
    const led = effSuit(s.trick[0]!.card, s.trump);
    throw new KozelError(hand.some((c) => effSuit(c, s.trump) === led) ? 'must_follow' : 'must_trump');
  }
  const hands = s.hands.map((h, i) => (i === a.player ? h.filter((c) => !sameCard(c, a.card)) : h));
  const trick = [...s.trick, { seat: a.player, card: a.card }];
  if (trick.length < 4) return { ...s, hands, trick, turn: (a.player + 1) % 4 };

  const winner = trickWinner(trick, s.trump);
  const team = teamOf(winner);
  const pts = s.points.slice() as [number, number];
  const tr = s.tricks.slice() as [number, number];
  pts[team] += trick.reduce((n, t) => n + points(t.card), 0);
  tr[team] += 1;
  const next: KozelState = { ...s, hands, trick: [], lastTrick: trick, lastTrickWinner: winner, turn: winner, points: pts, tricks: tr };
  if (hands[0]!.length > 0) return next;
  return scoreDeal(next);
}

function scoreDeal(s: KozelState): KozelState {
  const penalty: [number, number] = [0, 0];
  let eggs = false;
  let eggsCarry = s.eggsCarry;
  if (s.points[0] === 60) {
    eggs = true;
    eggsCarry += 2;
  } else {
    const losing: Team = s.points[0] > 60 ? 1 : 0;
    const base = s.tricks[losing] === 0 ? 6 : s.points[losing] <= 30 ? 4 : 2;
    penalty[losing] = base + eggsCarry;
    eggsCarry = 0;
  }
  const penalties: [number, number] = [s.penalties[0] + penalty[0], s.penalties[1] + penalty[1]];
  const lastDeal = { points: s.points, tricks: s.tricks, penalty, eggs };
  const over = penalties.some((p) => p >= s.rules.target);
  return {
    ...s,
    penalties,
    eggsCarry,
    lastDeal,
    phase: over ? 'finished' : 'dealOver',
    loser: over ? (penalties[0] >= s.rules.target ? 0 : 1) : null,
  };
}

export interface KozelView extends Omit<KozelState, 'hands' | 'seed'> {
  hand: Card[];
  counts: number[];
  legal: Card[];
}

export function viewFor(s: KozelState, seat: number): KozelView {
  const { hands, seed: _seed, ...rest } = s;
  return { ...rest, hand: hands[seat]!.slice(), counts: hands.map((h) => h.length), legal: legalCards(s, seat) };
}
