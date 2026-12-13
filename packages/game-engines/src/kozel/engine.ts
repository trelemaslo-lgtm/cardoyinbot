/**
 * Козёл (CARD ARENA rules) — 4 players in two teams (seats 0+2 vs 1+3) or 2 players one against one, 36 cards.
 *
 *  1. Points: A 11, 10 10, K 4, Q 3, J 2, 9–6 0 (120 in the deck). A team needs 61+ to win the game.
 *     Order inside a suit: A > 10 > K > Q > J > 9 > 8 > 7 > 6.
 *  2. Everyone gets 4 cards; the other 20 form the stock. At the very bottom of the stock lies a face-down
 *     trump card, right above it a face-up trump card that everybody sees; the trump suit is that card's.
 *  3. When the face-up trump has been drawn, the next player takes the hidden bottom card and its suit
 *     becomes the new trump for the rest of the game.
 *  4. The leader puts down one or more cards of one suit. Going clockwise, every other player answers with
 *     the same number of cards: either they beat the strongest set on the table (each of their cards beats a
 *     different card of it: higher of the same suit, or a trump over a non-trump) or they give up and lay
 *     the same number of any cards face down.
 *  5. All cards of the round go to the last player who beat; that player draws first from the stock (one
 *     card at a time, clockwise, until everyone has 4 or the stock is empty) and leads next.
 *  6. A player holding four cards of one suit may lead all of them out of turn at the start of a round.
 *     If several players can, the one whose turn comes first has priority.
 *  7. Teammates' points are added together. Whoever took the last round leads the next game.
 *  8. Penalties: after each game the losing side gets penalty points by its own total — 30 or more: 2,
 *     1–29: 4, nothing at all: 6 (shown as −2 / −4 / −6). A 60:60 draw gives no penalty. Penalties add up
 *     over the match; the side that first reaches 12 loses the match.
 */
import { createRng, deck36, sameCard, shuffle, type Card, type Suit } from '../cards';

export type Team = 0 | 1;
export const teamOf = (seat: number): Team => (seat % 2) as Team;

export const CARD_POINTS: Record<number, number> = { 14: 11, 10: 10, 13: 4, 12: 3, 11: 2 };
export const points = (c: Card) => CARD_POINTS[c.rank] ?? 0;
const ORDER: Record<number, number> = { 6: 0, 7: 1, 8: 2, 9: 3, 11: 4, 12: 5, 13: 6, 10: 7, 14: 8 };
export const order = (c: Card) => ORDER[c.rank]!;

export const HAND = 4;
export const PENALTY_LIMIT = 12;

/** Penalty for the losing side by the points it collected in the game. */
export function penaltyFor(loserPoints: number): number {
  if (loserPoints <= 0) return 6;
  if (loserPoints < 30) return 4;
  return 2;
}

export interface KozelPlay {
  seat: number;
  cards: Card[];
  kind: 'lead' | 'beat' | 'discard';
}

export interface KozelGameResult {
  points: [number, number];
  rounds: [number, number];
  winner: Team | null;
  lastTaker: number;
  /** Penalty given to each side for this game. */
  penalty: [number, number];
}

export interface KozelState {
  seed: number;
  /** 2 (one against one) or 4 (two teams). Teams are seat % 2 in both cases. */
  players: number;
  gameNo: number;
  hands: Card[][];
  /** Index 0 is drawn first. The second-to-last card is the face-up trump, the last one is the hidden trump. */
  stock: Card[];
  trump: Suit;
  /** Suit of the hidden trump once it has been taken (it is then public). */
  hiddenTrumpSuit: Suit | null;
  leader: number;
  turn: number;
  plays: KozelPlay[];
  /** Index in `plays` of the set currently winning the round. */
  winning: number;
  lastRound: { plays: KozelPlay[]; winner: number } | null;
  points: [number, number];
  rounds: [number, number];
  phase: 'playing' | 'over';
  result: KozelGameResult | null;
  /** Games won by each team in this session, plus draws. */
  series: { wins: [number, number]; draws: number };
  /** Accumulated penalty points of each side (shown with a minus). */
  penalties: [number, number];
  /** Set when a side reached PENALTY_LIMIT: that side lost the match, no further games. */
  matchLoser: Team | null;
  /** Every finished game of the match: card points and the penalty each side got. */
  log?: { points: [number, number]; penalty: [number, number] }[];
}

export type KozelAction =
  | { type: 'lead'; player: number; cards: Card[] }
  | { type: 'beat'; player: number; cards: Card[] }
  | { type: 'discard'; player: number; cards: Card[] }
  | { type: 'nextGame'; player: number };

export type KozelErrorCode =
  | 'not_your_turn' | 'bad_phase' | 'no_such_card' | 'mixed_suits' | 'wrong_count' | 'does_not_beat'
  | 'no_priority' | 'not_four_of_suit';

export class KozelError extends Error {
  constructor(public code: KozelErrorCode) {
    super(code);
  }
}

export function beatsCard(a: Card, b: Card, trump: Suit): boolean {
  if (a.suit === b.suit) return order(a) > order(b);
  return a.suit === trump;
}

/** Whether `set` beats `target` card for card (some one-to-one assignment). */
export function beatsSet(set: Card[], target: Card[], trump: Suit): boolean {
  if (set.length !== target.length) return false;
  const used = target.map(() => false);
  const go = (i: number): boolean => {
    if (i === set.length) return true;
    for (let j = 0; j < target.length; j++) {
      if (!used[j] && beatsCard(set[i]!, target[j]!, trump)) {
        used[j] = true;
        if (go(i + 1)) return true;
        used[j] = false;
      }
    }
    return false;
  };
  return go(0);
}

export const fourOfSuit = (hand: Card[]) => hand.length === HAND && hand.every((c) => c.suit === hand[0]!.suit);

/** The open (face-up) trump card while it is still in the stock. */
export function openTrump(s: Pick<KozelState, 'stock'>): Card | null {
  return s.stock.length >= 2 ? s.stock[s.stock.length - 2]! : null;
}

/** Seats that answer in the current round, in order. */
export function responders(s: Pick<KozelState, 'leader' | 'players'>): number[] {
  return Array.from({ length: s.players - 1 }, (_, i) => (s.leader + i + 1) % s.players);
}

/**
 * Who may lead four of a suit out of turn now: the first such player after the leader, if any.
 * (The leader simply leads them in turn.)
 */
export function outOfTurnClaimant(s: KozelState): number | null {
  if (s.phase !== 'playing' || s.plays.length) return null;
  for (const p of responders(s)) if (fourOfSuit(s.hands[p]!)) return p;
  return null;
}

type Carry = Pick<KozelState, 'series' | 'penalties' | 'log'>;

function startGame(seed: number, players: number, gameNo: number, leader: number, carry: Carry): KozelState {
  const deck = shuffle(deck36(), createRng((seed ^ Math.imul(gameNo + 1, 0x9e3779b1)) >>> 0));
  const hands: Card[][] = Array.from({ length: players }, () => []);
  for (let r = 0; r < HAND; r++) for (let i = 0; i < players; i++) hands[(leader + i) % players]!.push(deck.pop()!);
  const stock = deck; // 20 cards with 4 players, 28 with 2
  return {
    seed,
    players,
    gameNo,
    hands,
    stock,
    trump: stock[stock.length - 2]!.suit,
    hiddenTrumpSuit: null,
    leader,
    turn: leader,
    plays: [],
    winning: 0,
    lastRound: null,
    points: [0, 0],
    rounds: [0, 0],
    phase: 'playing',
    result: null,
    series: carry.series,
    penalties: carry.penalties,
    matchLoser: null,
    log: carry.log ?? [],
  };
}

export function newGame(opts: { seed: number; players?: number }): KozelState {
  const players = opts.players === 2 ? 2 : 4;
  const leader = Math.floor(createRng(opts.seed)() * players);
  return startGame(opts.seed, players, 0, leader, { series: { wins: [0, 0], draws: 0 }, penalties: [0, 0], log: [] });
}

function takeFromHand(hand: Card[], cards: Card[]): Card[] | null {
  if (!cards.length) return null;
  const rest = hand.slice();
  for (const c of cards) {
    const i = rest.findIndex((h) => sameCard(h, c));
    if (i < 0) return null;
    rest.splice(i, 1);
  }
  return rest;
}

export function applyAction(s: KozelState, a: KozelAction): KozelState {
  if (a.type === 'nextGame') {
    if (s.phase !== 'over' || s.matchLoser !== null) throw new KozelError('bad_phase');
    return startGame(s.seed, s.players, s.gameNo + 1, s.result!.lastTaker, s);
  }
  if (s.phase !== 'playing') throw new KozelError('bad_phase');
  const rest = takeFromHand(s.hands[a.player]!, a.cards);
  if (!rest) throw new KozelError('no_such_card');

  if (a.type === 'lead') {
    if (s.plays.length) throw new KozelError('not_your_turn');
    let leader = s.leader;
    if (a.player !== s.leader) {
      // Out of turn: only with four cards of one suit, all of them, and only with priority.
      if (!fourOfSuit(s.hands[a.player]!) || a.cards.length !== HAND) throw new KozelError('not_four_of_suit');
      if (outOfTurnClaimant(s) !== a.player) throw new KozelError('no_priority');
      leader = a.player;
    }
    if (!a.cards.every((c) => c.suit === a.cards[0]!.suit)) throw new KozelError('mixed_suits');
    const hands = s.hands.map((h, i) => (i === a.player ? rest : h));
    return { ...s, hands, leader, plays: [{ seat: a.player, cards: a.cards, kind: 'lead' }], winning: 0, turn: (leader + 1) % s.players };
  }

  // beat / discard
  if (!s.plays.length || a.player !== s.turn) throw new KozelError('not_your_turn');
  const need = s.plays[0]!.cards.length;
  if (a.cards.length !== need) throw new KozelError('wrong_count');
  let winning = s.winning;
  if (a.type === 'beat') {
    if (!beatsSet(a.cards, s.plays[s.winning]!.cards, s.trump)) throw new KozelError('does_not_beat');
    winning = s.plays.length;
  }
  const hands = s.hands.map((h, i) => (i === a.player ? rest : h));
  const plays = [...s.plays, { seat: a.player, cards: a.cards, kind: a.type }];
  if (plays.length < s.players) return { ...s, hands, plays, winning, turn: (a.player + 1) % s.players };
  return finishRound({ ...s, hands, plays, winning });
}

function finishRound(s: KozelState): KozelState {
  const winner = s.plays[s.winning]!.seat;
  const team = teamOf(winner);
  const pts = s.points.slice() as [number, number];
  const rounds = s.rounds.slice() as [number, number];
  pts[team] += s.plays.reduce((n, p) => n + p.cards.reduce((k, c) => k + points(c), 0), 0);
  rounds[team] += 1;

  // Draw: one card at a time, starting with the winner, until hands are full or the stock is empty.
  const hands = s.hands.map((h) => h.slice());
  const stock = s.stock.slice();
  let trump = s.trump;
  let hiddenTrumpSuit = s.hiddenTrumpSuit;
  let seat = winner;
  let guard = 0;
  while (stock.length && hands.some((h) => h.length < HAND) && guard++ < 64) {
    if (hands[seat]!.length < HAND) {
      const c = stock.shift()!;
      hands[seat]!.push(c);
      if (stock.length === 0) {
        // That was the hidden trump: its suit becomes trump.
        trump = c.suit;
        hiddenTrumpSuit = c.suit;
      }
    }
    seat = (seat + 1) % s.players;
  }

  const next: KozelState = {
    ...s,
    hands,
    stock,
    trump,
    hiddenTrumpSuit,
    points: pts,
    rounds,
    plays: [],
    winning: 0,
    leader: winner,
    turn: winner,
    lastRound: { plays: s.plays, winner },
  };
  if (hands.some((h) => h.length)) return next;

  const winTeam: Team | null = pts[0] >= 61 ? 0 : pts[1] >= 61 ? 1 : null;
  const series = {
    wins: [s.series.wins[0] + (winTeam === 0 ? 1 : 0), s.series.wins[1] + (winTeam === 1 ? 1 : 0)] as [number, number],
    draws: s.series.draws + (winTeam === null ? 1 : 0),
  };
  const penalty: [number, number] = [0, 0];
  if (winTeam !== null) {
    const loser = (1 - winTeam) as Team;
    penalty[loser] = penaltyFor(pts[loser]);
  }
  const penalties: [number, number] = [s.penalties[0] + penalty[0], s.penalties[1] + penalty[1]];
  const matchLoser: Team | null = penalties[0] >= PENALTY_LIMIT ? 0 : penalties[1] >= PENALTY_LIMIT ? 1 : null;
  return { ...next, phase: 'over', series, penalties, matchLoser, log: [...(s.log ?? []), { points: pts, penalty }], result: { points: pts, rounds, winner: winTeam, lastTaker: winner, penalty } };
}

export interface KozelView extends Omit<KozelState, 'hands' | 'seed' | 'stock' | 'plays' | 'lastRound'> {
  hand: Card[];
  counts: number[];
  stockCount: number;
  openTrump: Card | null;
  /** Face-down discards of other players are hidden (null cards). */
  plays: { seat: number; kind: KozelPlay['kind']; cards: (Card | null)[] }[];
  lastRound: { plays: { seat: number; kind: KozelPlay['kind']; cards: (Card | null)[] }[]; winner: number } | null;
  need: number;
  canClaimFour: boolean;
}

const hidePlays = (plays: KozelPlay[], seat: number) =>
  plays.map((p) => ({ seat: p.seat, kind: p.kind, cards: p.kind === 'discard' && p.seat !== seat ? p.cards.map(() => null) : p.cards.slice() }));

export function viewFor(s: KozelState, seat: number): KozelView {
  const { hands, seed: _seed, stock, plays, lastRound, ...rest } = s;
  return {
    ...rest,
    // Card points are counted when the game is over, not shown while it is played.
    points: s.phase === 'over' ? s.points : [0, 0],
    hand: hands[seat]!.slice(),
    counts: hands.map((h) => h.length),
    stockCount: stock.length,
    openTrump: openTrump(s),
    plays: hidePlays(plays, seat),
    lastRound: lastRound ? { winner: lastRound.winner, plays: hidePlays(lastRound.plays, seat) } : null,
    need: plays.length ? plays[0]!.cards.length : 0,
    canClaimFour: outOfTurnClaimant(s) === seat && s.leader !== seat,
  };
}
