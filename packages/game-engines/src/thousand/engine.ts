/**
 * Тысяча (1000) — 2–4 players, 24 cards (9 … A). With 4 players the dealer sits the deal out.
 *
 * The variant implemented here (and shown to players in the rules panel):
 *  - Order and points: A 11, 10 10, K 4, Q 3, J 2, 9 0 (120 per deal).
 *  - 3 active players get 7 cards each plus a 3-card «прикуп»; 2 players get 10 each plus a 4-card прикуп.
 *  - Bidding: the player left of the dealer opens with an obligatory 100; then, in turn, players raise
 *    by `bidStep` or pass (a pass is final). Without a marriage in hand you cannot bid above 120.
 *  - The declarer takes the прикуп (shown to everybody). With 3 players they then give one card to each
 *    opponent; with 2 players they bury 4 cards (their points count for the declarer). The declarer may
 *    now raise their own bid.
 *  - The declarer leads. Follow suit; without it you must trump if a trump has been declared and you
 *    hold one; otherwise any card.
 *  - Marriage (K+Q of a suit): when you lead a K or Q while holding its partner and have already won a
 *    trick, the marriage is declared automatically: that suit becomes trump and you score
 *    ♠40, ♣60, ♦80, ♥100.
 *  - Declarer: +bid if card points + marriages reach the bid, otherwise −bid. Opponents add their points
 *    rounded to the nearest 5.
 *  - «Бочка»: reaching 880 stops you at 880; from there only a successful contract counts, and you need
 *    it within 3 deals or you fall back by 120. «Болт»: scoring nothing in a deal; every third bolt costs 120.
 *    Optional «самосвал»: landing exactly on 555 resets the score to 0.
 *  - First to 1000 wins.
 */
import { createRng, sameCard, shuffle, SUITS, type Card, type Rank, type Suit } from '../cards';

export interface ThousandRules {
  bidStep: 5 | 10;
  noMarriageCap: boolean;
  barrel: boolean;
  bolts: boolean;
  dump555: boolean;
}
export const DEFAULT_THOUSAND_RULES: ThousandRules = { bidStep: 5, noMarriageCap: true, barrel: true, bolts: true, dump555: false };

export const MARRIAGE: Record<Suit, number> = { spades: 40, clubs: 60, diamonds: 80, hearts: 100 };
export const POINTS: Record<number, number> = { 14: 11, 10: 10, 13: 4, 12: 3, 11: 2, 9: 0 };
const ORDER: Record<number, number> = { 9: 0, 11: 1, 12: 2, 13: 3, 10: 4, 14: 5 };
export const cardPoints = (c: Card) => POINTS[c.rank]!;
export const order = (c: Card) => ORDER[c.rank]!;

export function deck24(): Card[] {
  const out: Card[] = [];
  for (const suit of SUITS) for (const rank of [9, 10, 11, 12, 13, 14] as Rank[]) out.push({ suit, rank });
  return out;
}

export interface ThousandPlayer {
  hand: Card[];
  score: number;
  bolts: number;
  barrelDeals: number;
}

export interface ThousandDealResult {
  declarer: number;
  bid: number;
  made: boolean;
  points: number[];
  delta: number[];
  notes: string[];
}

export interface ThousandState {
  rules: ThousandRules;
  seed: number;
  dealNo: number;
  dealer: number;
  players: ThousandPlayer[];
  /** Seats that play this deal (the dealer sits out with 4 players). */
  active: number[];
  prikup: Card[];
  phase: 'bidding' | 'prikup' | 'playing' | 'dealOver' | 'finished';
  turn: number;
  bid: number;
  bidder: number;
  passed: number[];
  /** Highest bid each player has made this deal, for display. */
  bids: Record<number, number | 'pass'>;
  declarer: number;
  prikupShown: Card[];
  buried: Card[];
  trump: Suit | null;
  trick: { seat: number; card: Card }[];
  lastTrick: { seat: number; card: Card }[] | null;
  lastTrickWinner: number | null;
  taken: number[];
  tricksWon: number[];
  marriages: { seat: number; suit: Suit }[];
  lastDeal: ThousandDealResult | null;
  winner: number | null;
  /** Every finished deal: score change and the running total of each player. */
  log?: { delta: number[]; total: number[] }[];
}

export type ThousandAction =
  | { type: 'bid'; player: number; amount: number }
  | { type: 'pass'; player: number }
  /** Declarer after taking the прикуп: cards go to the opponents in seat order (3 players) or are buried (2 players). */
  | { type: 'distribute'; player: number; cards: Card[]; bid: number }
  | { type: 'play'; player: number; card: Card }
  | { type: 'nextDeal'; player: number };

export class ThousandError extends Error {
  constructor(
    public code:
      | 'not_your_turn' | 'bad_phase' | 'bid_too_low' | 'bid_too_high' | 'bad_step' | 'opener_cannot_pass'
      | 'bad_cards' | 'no_such_card' | 'must_follow' | 'must_trump',
  ) {
    super(code);
  }
}

export function marriagesIn(hand: Card[]): Suit[] {
  return SUITS.filter((s) => hand.some((c) => c.suit === s && c.rank === 13) && hand.some((c) => c.suit === s && c.rank === 12));
}

/** Highest bid this hand may make. */
export function maxBid(rules: ThousandRules, hand: Card[]): number {
  const m = marriagesIn(hand).reduce((n, s) => n + MARRIAGE[s], 0);
  if (rules.noMarriageCap && m === 0) return 120;
  return 120 + m;
}

const roundTo5 = (n: number) => Math.round(n / 5) * 5;

function nextIn(active: number[], seat: number): number {
  return active[(active.indexOf(seat) + 1) % active.length]!;
}

function deal(base: Pick<ThousandState, 'rules' | 'seed' | 'dealNo' | 'dealer' | 'players' | 'winner' | 'lastDeal' | 'log'>): ThousandState {
  const n = base.players.length;
  const rng = createRng((base.seed ^ Math.imul(base.dealNo + 1, 0x9e3779b1)) >>> 0);
  const deck = shuffle(deck24(), rng);
  const order = Array.from({ length: n }, (_, i) => (base.dealer + 1 + i) % n);
  const active = n === 4 ? order.filter((s) => s !== base.dealer) : order;
  const per = active.length === 2 ? 10 : 7;
  const players = base.players.map((p) => ({ ...p, hand: [] as Card[] }));
  let k = 0;
  for (let r = 0; r < per; r++) for (const s of active) players[s]!.hand.push(deck[k++]!);
  const prikup = deck.slice(k);
  const opener = active[0]!;
  return {
    ...base,
    players,
    active,
    prikup,
    phase: 'bidding',
    turn: nextIn(active, opener),
    bid: 100,
    bidder: opener,
    passed: [],
    bids: { [opener]: 100 },
    declarer: opener,
    prikupShown: [],
    buried: [],
    trump: null,
    trick: [],
    lastTrick: null,
    lastTrickWinner: null,
    taken: players.map(() => 0),
    tricksWon: players.map(() => 0),
    marriages: [],
  };
}

export function newGame(opts: { players: number; seed: number; rules?: Partial<ThousandRules> }): ThousandState {
  if (opts.players < 2 || opts.players > 4) throw new Error('1000 is played by 2–4 players');
  const rules = { ...DEFAULT_THOUSAND_RULES, ...opts.rules };
  return deal({
    rules,
    seed: opts.seed,
    dealNo: 0,
    dealer: Math.floor(createRng(opts.seed)() * opts.players),
    players: Array.from({ length: opts.players }, () => ({ hand: [], score: 0, bolts: 0, barrelDeals: 0 })),
    winner: null,
    lastDeal: null,
    log: [],
  });
}

export function legalCards(s: ThousandState, seat: number): Card[] {
  if (s.phase !== 'playing' || s.turn !== seat) return [];
  const hand = s.players[seat]!.hand;
  if (!s.trick.length) return hand.slice();
  const led = s.trick[0]!.card.suit;
  const follow = hand.filter((c) => c.suit === led);
  if (follow.length) return follow;
  if (s.trump) {
    const trumps = hand.filter((c) => c.suit === s.trump);
    if (trumps.length) return trumps;
  }
  return hand.slice();
}

export function trickWinner(trick: { seat: number; card: Card }[], trump: Suit | null): number {
  let best = trick[0]!;
  for (const t of trick.slice(1)) {
    const b = best.card;
    const c = t.card;
    if (c.suit === b.suit ? order(c) > order(b) : c.suit === trump) best = t;
  }
  return best.seat;
}

/** Whether leading this card now declares a marriage. */
export function declaresMarriage(s: ThousandState, seat: number, card: Card): boolean {
  if (s.trick.length || (card.rank !== 12 && card.rank !== 13)) return false;
  if (s.tricksWon[seat]! === 0) return false;
  const partner = card.rank === 12 ? 13 : 12;
  return s.players[seat]!.hand.some((c) => c.suit === card.suit && c.rank === partner);
}

const clonePlayers = (s: ThousandState) => s.players.map((p) => ({ ...p, hand: p.hand.slice() }));

export function applyAction(s: ThousandState, a: ThousandAction): ThousandState {
  if (a.type === 'nextDeal') {
    if (s.phase !== 'dealOver') throw new ThousandError('bad_phase');
    return deal({ ...s, dealNo: s.dealNo + 1, dealer: (s.dealer + 1) % s.players.length });
  }
  if (a.player !== s.turn) throw new ThousandError('not_your_turn');

  if (a.type === 'bid' || a.type === 'pass') {
    if (s.phase !== 'bidding') throw new ThousandError('bad_phase');
    let { bid, bidder } = s;
    const passed = s.passed.slice();
    const bids = { ...s.bids };
    if (a.type === 'pass') {
      passed.push(a.player);
      bids[a.player] = 'pass';
    } else {
      if (a.amount % s.rules.bidStep !== 0) throw new ThousandError('bad_step');
      if (a.amount < s.bid + s.rules.bidStep) throw new ThousandError('bid_too_low');
      if (a.amount > maxBid(s.rules, s.players[a.player]!.hand)) throw new ThousandError('bid_too_high');
      bid = a.amount;
      bidder = a.player;
      bids[a.player] = a.amount;
    }
    const left = s.active.filter((p) => !passed.includes(p));
    if (left.length === 1 && (left[0] === bidder)) {
      // Bidding is over: the declarer picks up the прикуп.
      const players = clonePlayers(s);
      players[bidder]!.hand.push(...s.prikup);
      return { ...s, players, bid, bidder, passed, bids, declarer: bidder, prikupShown: s.prikup, prikup: [], phase: 'prikup', turn: bidder };
    }
    let turn = nextIn(s.active, a.player);
    while (passed.includes(turn)) turn = nextIn(s.active, turn);
    return { ...s, bid, bidder, passed, bids, turn };
  }

  if (a.type === 'distribute') {
    if (s.phase !== 'prikup') throw new ThousandError('bad_phase');
    const players = clonePlayers(s);
    const hand = players[a.player]!.hand;
    const need = s.active.length === 2 ? s.prikupShown.length : s.active.length - 1;
    const distinct = a.cards.filter((c, i) => a.cards.findIndex((d) => sameCard(c, d)) === i);
    if (a.cards.length !== need || distinct.length !== need || !a.cards.every((c) => hand.some((h) => sameCard(h, c)))) {
      throw new ThousandError('bad_cards');
    }
    const remaining = hand.filter((h) => !a.cards.some((c) => sameCard(c, h)));
    if (a.bid < s.bid || a.bid % s.rules.bidStep !== 0) throw new ThousandError('bid_too_low');
    if (a.bid > Math.max(s.bid, maxBid(s.rules, remaining))) throw new ThousandError('bid_too_high');
    players[a.player]!.hand = remaining;
    let buried: Card[] = [];
    if (s.active.length === 2) buried = a.cards;
    else {
      const opps = s.active.filter((p) => p !== a.player);
      opps.forEach((o, i) => players[o]!.hand.push(a.cards[i]!));
    }
    const taken = s.taken.slice();
    taken[a.player]! += buried.reduce((n, c) => n + cardPoints(c), 0);
    return { ...s, players, buried, taken, bid: a.bid, phase: 'playing', turn: a.player };
  }

  // play
  if (s.phase !== 'playing') throw new ThousandError('bad_phase');
  const players = clonePlayers(s);
  const hand = players[a.player]!.hand;
  if (!hand.some((c) => sameCard(c, a.card))) throw new ThousandError('no_such_card');
  if (!legalCards(s, a.player).some((c) => sameCard(c, a.card))) {
    throw new ThousandError(hand.some((c) => c.suit === s.trick[0]!.card.suit) ? 'must_follow' : 'must_trump');
  }
  let { trump } = s;
  const marriages = s.marriages.slice();
  const taken = s.taken.slice();
  if (declaresMarriage(s, a.player, a.card)) {
    trump = a.card.suit;
    marriages.push({ seat: a.player, suit: a.card.suit });
    taken[a.player]! += MARRIAGE[a.card.suit];
  }
  players[a.player]!.hand = hand.filter((c) => !sameCard(c, a.card));
  const trick = [...s.trick, { seat: a.player, card: a.card }];
  if (trick.length < s.active.length) return { ...s, players, trump, marriages, taken, trick, turn: nextIn(s.active, a.player) };

  const w = trickWinner(trick, trump);
  taken[w]! += trick.reduce((n, t) => n + cardPoints(t.card), 0);
  const tricksWon = s.tricksWon.slice();
  tricksWon[w]! += 1;
  const next: ThousandState = { ...s, players, trump, marriages, taken, tricksWon, trick: [], lastTrick: trick, lastTrickWinner: w, turn: w };
  if (players[w]!.hand.length > 0) return next;
  return scoreDeal(next);
}

function scoreDeal(s: ThousandState): ThousandState {
  const r = s.rules;
  const players = s.players.map((p) => ({ ...p }));
  const delta = players.map(() => 0);
  const notes: string[] = [];
  const made = s.taken[s.declarer]! >= s.bid;
  const onBarrel = (i: number) => r.barrel && s.players[i]!.score >= 880 && s.players[i]!.score < 1000;

  for (const i of s.active) {
    if (i === s.declarer) delta[i] = made ? s.bid : -s.bid;
    else if (!onBarrel(i)) delta[i] = roundTo5(s.taken[i]!);
    if (r.bolts && s.taken[i] === 0 && i !== s.declarer) {
      players[i]!.bolts += 1;
      if (players[i]!.bolts % 3 === 0) {
        delta[i]! -= 120;
        notes.push(`bolt3:${i}`);
      } else notes.push(`bolt:${i}`);
    }
  }
  let winner: number | null = null;
  for (let i = 0; i < players.length; i++) {
    const p = players[i]!;
    const before = p.score;
    let score = before + delta[i]!;
    if (r.barrel && onBarrel(i)) {
      if (score >= 1000) winner = i;
      else if (score < 880) p.barrelDeals = 0; // failed contract: off the barrel
      else {
        score = 880;
        p.barrelDeals += 1;
        if (p.barrelDeals >= 3) {
          score = 880 - 120;
          p.barrelDeals = 0;
          notes.push(`barrelFall:${i}`);
        }
      }
    } else if (r.barrel && score >= 880) {
      if (score >= 1000 && i === s.declarer) winner = i;
      else {
        score = 880;
        p.barrelDeals = 0;
        notes.push(`barrel:${i}`);
      }
    } else if (!r.barrel && score >= 1000) {
      if (winner === null || i === s.declarer) winner = i;
    }
    if (r.dump555 && score === 555) {
      score = 0;
      notes.push(`dump:${i}`);
    }
    p.score = score;
    delta[i] = score - before;
  }
  // Only one player can sit on the barrel: whoever was there before falls off when somebody new arrives.
  if (r.barrel) {
    const arrivals = notes.filter((x) => x.startsWith('barrel:')).map((x) => Number(x.split(':')[1]));
    if (arrivals.length) {
      for (let i = 0; i < players.length; i++) {
        if (!arrivals.includes(i) && players[i]!.score === 880 && s.players[i]!.score >= 880) {
          players[i]!.score -= 120;
          delta[i]! -= 120;
          players[i]!.barrelDeals = 0;
          notes.push(`barrelFall:${i}`);
        }
      }
    }
  }
  return {
    ...s,
    players,
    phase: winner !== null ? 'finished' : 'dealOver',
    winner,
    lastDeal: { declarer: s.declarer, bid: s.bid, made, points: s.taken.slice(), delta, notes },
    log: [...(s.log ?? []), { delta, total: players.map((p) => p.score) }],
  };
}

export interface ThousandView extends Omit<ThousandState, 'players' | 'prikup' | 'buried' | 'seed'> {
  hand: Card[];
  players: { cards: number; score: number; bolts: number; barrelDeals: number }[];
  prikupCount: number;
  legal: Card[];
  maxBid: number;
  canPassBid: boolean;
}

export function viewFor(s: ThousandState, seat: number): ThousandView {
  const { players, prikup, buried: _b, seed: _seed, ...rest } = s;
  const hand = players[seat]!.hand;
  return {
    ...rest,
    // Points taken in tricks are counted at the end of the deal, not shown while it is played.
    taken: s.phase === 'dealOver' || s.phase === 'finished' ? s.taken.slice() : s.taken.map(() => 0),
    hand: hand.slice(),
    players: players.map((p) => ({ cards: p.hand.length, score: p.score, bolts: p.bolts, barrelDeals: p.barrelDeals })),
    prikupCount: prikup.length,
    legal: legalCards(s, seat),
    maxBid: maxBid(s.rules, hand),
    canPassBid: s.phase === 'bidding' && s.turn === seat,
  };
}
