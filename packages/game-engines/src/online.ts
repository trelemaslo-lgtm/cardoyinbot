/**
 * One uniform interface over the four engines, used by the authoritative game server (Durable Object)
 * and by tests. The server never trusts client input: actions are re-parsed here, the acting seat is
 * always taken from the authenticated connection, and the engine re-validates every move.
 */
import { SUITS, type Card, type Rank, type Suit } from './cards';
import * as durak from './durak';
import * as g108 from './g108';
import * as kozel from './kozel';
import * as thousand from './thousand';

export type OnlineGameId = 'durak' | 'kozel' | 'game108' | 'thousand';
export type SeatResult = { seat: number; result: 'win' | 'loss' | 'draw'; place: number; score: number | null; team: 0 | 1 | null };

export interface OnlineGame<S = unknown, A = unknown, V = unknown> {
  id: OnlineGameId;
  minPlayers: number;
  maxPlayers: number;
  /** Allowed table sizes when not every count in min..max is valid (Козёл: 2 or 4). */
  playerCounts?: number[];
  variants: string[];
  /** Keeps only known rule keys with allowed values. */
  sanitizeRules(variant: string, raw: unknown): Record<string, unknown>;
  create(players: number, seed: number, variant: string, rules: Record<string, unknown>): S;
  apply(s: S, a: A): S;
  view(s: S, seat: number): V;
  /** Seats whose move is awaited right now (drives turn timers and bot/auto moves). */
  awaiting(s: S): number[];
  /** Move for a bot, or for a human who ran out of time / left. */
  auto(s: S, seat: number, rng: () => number): A | null;
  /** Between deals: the state is paused until `next` is applied. */
  paused(s: S): boolean;
  next(s: S): S;
  finished(s: S): boolean;
  outcome(s: S): SeatResult[];
  /** Turns raw client JSON into an action for `seat`, or null if malformed. */
  parseAction(raw: unknown, seat: number): A | null;
}

// ----------------------------------------------------------------- parsing helpers
type Raw = Record<string, unknown>;
const isObj = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);

export function parseCard(x: unknown): Card | null {
  if (!isObj(x)) return null;
  const { suit, rank } = x;
  if (typeof suit !== 'string' || !SUITS.includes(suit as Suit)) return null;
  if (typeof rank !== 'number' || !Number.isInteger(rank) || rank < 6 || rank > 14) return null;
  return { suit: suit as Suit, rank: rank as Rank };
}

function parseCards(x: unknown, max = 10): Card[] | null {
  if (!Array.isArray(x) || x.length === 0 || x.length > max) return null;
  const out = x.map(parseCard);
  return out.every((c): c is Card => c !== null) ? out : null;
}

const parseSuit = (x: unknown): Suit | null => (typeof x === 'string' && SUITS.includes(x as Suit) ? (x as Suit) : null);
const smallInt = (x: unknown, lo: number, hi: number): number | null =>
  typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi ? x : null;

function ranked(scores: { seat: number; score: number }[], better: 'low' | 'high'): Map<number, number> {
  const sorted = scores.slice().sort((a, b) => (better === 'low' ? a.score - b.score : b.score - a.score));
  const place = new Map<number, number>();
  sorted.forEach((x, i) => place.set(x.seat, i + 1));
  return place;
}

// ----------------------------------------------------------------- Дурак
const durakGame: OnlineGame<durak.DurakState, durak.DurakAction, durak.DurakView> = {
  id: 'durak',
  minPlayers: 2,
  maxPlayers: 6,
  variants: ['podkidnoy', 'perevodnoy'],
  sanitizeRules(_variant, raw) {
    const r = isObj(raw) ? raw : {};
    return { firstBoutLimit: r.firstBoutLimit === 6 ? 6 : 5, throwIn: r.throwIn === 'neighbors' ? 'neighbors' : 'all' };
  },
  create(players, seed, variant, rules) {
    return durak.newGame({
      playerIds: Array.from({ length: players }, (_, i) => `p${i}`),
      seed,
      rules: { variant: variant === 'perevodnoy' ? 'perevodnoy' : 'podkidnoy', ...(rules as Partial<durak.DurakRules>) },
    });
  },
  apply: durak.applyAction,
  view: durak.viewFor,
  awaiting(s) {
    if (s.phase !== 'playing') return [];
    return s.players.map((_, i) => i).filter((i) => durak.hasAnyMove(durak.legalMoves(s, i)));
  },
  auto: (s, seat, rng) => durak.chooseBotAction(s, seat, 'normal', rng),
  paused: () => false,
  next: (s) => s,
  finished: (s) => s.phase === 'finished',
  outcome(s) {
    const n = s.players.length;
    return s.players.map((_, seat) => {
      const idx = s.finishedOrder.indexOf(seat);
      const place = idx >= 0 ? idx + 1 : n;
      const result = s.loser === null ? 'draw' : seat === s.loser ? 'loss' : 'win';
      return { seat, result, place, score: null, team: null };
    });
  },
  parseAction(raw, seat) {
    if (!isObj(raw)) return null;
    switch (raw.type) {
      case 'attack':
      case 'transfer': {
        const card = parseCard(raw.card);
        return card ? { type: raw.type, player: seat, card } : null;
      }
      case 'defend': {
        const card = parseCard(raw.card);
        const attackIndex = smallInt(raw.attackIndex, 0, 5);
        return card && attackIndex !== null ? { type: 'defend', player: seat, card, attackIndex } : null;
      }
      case 'take':
      case 'pass':
        return { type: raw.type, player: seat };
      default:
        return null;
    }
  },
};

// ----------------------------------------------------------------- Козёл (a match = games until one side has −12)
const kozelGame: OnlineGame<kozel.KozelState, kozel.KozelAction, kozel.KozelView> = {
  id: 'kozel',
  minPlayers: 2,
  maxPlayers: 4,
  playerCounts: [2, 4],
  variants: ['classic'],
  sanitizeRules: () => ({}),
  create: (players, seed) => kozel.newGame({ seed, players }),
  apply: kozel.applyAction,
  view: kozel.viewFor,
  awaiting(s) {
    if (s.phase !== 'playing') return [];
    return [s.plays.length ? s.turn : s.leader];
  },
  auto(s, seat, rng) {
    if (s.phase !== 'playing') return null;
    if (!s.plays.length && seat !== s.leader) return null;
    return kozel.chooseBotAction(s, seat, 'normal', rng);
  },
  paused: (s) => s.phase === 'over' && s.matchLoser === null,
  next: (s) => kozel.applyAction(s, { type: 'nextGame', player: 0 }),
  finished: (s) => s.phase === 'over' && s.matchLoser !== null,
  outcome(s) {
    const loser = s.matchLoser;
    return Array.from({ length: s.players }, (_, seat) => {
      const team = kozel.teamOf(seat);
      const result = loser === null ? 'draw' : loser === team ? 'loss' : 'win';
      return { seat, result, place: result === 'loss' ? 2 : 1, score: -s.penalties[team], team: s.players === 4 ? team : null };
    });
  },
  parseAction(raw, seat) {
    if (!isObj(raw)) return null;
    if (raw.type === 'lead' || raw.type === 'beat' || raw.type === 'discard') {
      const cards = parseCards(raw.cards, 4);
      return cards ? { type: raw.type, player: seat, cards } : null;
    }
    return null;
  },
};

/** Bots inside a Козёл room may also claim a four-of-a-suit lead out of turn. */
export function kozelBotClaim(s: kozel.KozelState, seat: number, rng: () => number): kozel.KozelAction | null {
  if (s.phase !== 'playing' || s.plays.length || kozel.outOfTurnClaimant(s) !== seat) return null;
  return kozel.chooseBotAction(s, seat, 'normal', rng);
}

// ----------------------------------------------------------------- 108
const g108Game: OnlineGame<g108.G108State, g108.G108Action, g108.G108View> = {
  id: 'game108',
  minPlayers: 2,
  maxPlayers: 6,
  variants: ['classic'],
  sanitizeRules(_v, raw) {
    const r = isObj(raw) ? raw : {};
    return { exactReset: r.exactReset === 'half' ? 'half' : 'zero' };
  },
  create: (players, seed, _v, rules) => g108.newGame({ players, seed, rules: rules as Partial<g108.G108Rules> }),
  apply: g108.applyAction,
  view: g108.viewFor,
  awaiting: (s) => (s.phase === 'playing' ? [s.turn] : []),
  auto: (s, seat, rng) => g108.chooseBotAction(s, seat, 'normal', rng),
  paused: (s) => s.phase === 'roundOver',
  next: (s) => g108.applyAction(s, { type: 'nextRound', player: 0 }),
  finished: (s) => s.phase === 'finished',
  outcome(s) {
    const place = ranked(s.players.map((p, seat) => ({ seat, score: seat === s.winner ? -1e9 : p.score })), 'low');
    return s.players.map((p, seat) => ({ seat, result: seat === s.winner ? 'win' : 'loss', place: place.get(seat)!, score: p.score, team: null }));
  },
  parseAction(raw, seat) {
    if (!isObj(raw)) return null;
    switch (raw.type) {
      case 'play': {
        const card = parseCard(raw.card);
        if (!card) return null;
        const suit = raw.suit === undefined ? undefined : parseSuit(raw.suit);
        if (suit === null) return null;
        return suit ? { type: 'play', player: seat, card, suit } : { type: 'play', player: seat, card };
      }
      case 'draw':
      case 'pass':
        return { type: raw.type, player: seat };
      default:
        return null;
    }
  },
};

// ----------------------------------------------------------------- Тысяча
const thousandGame: OnlineGame<thousand.ThousandState, thousand.ThousandAction, thousand.ThousandView> = {
  id: 'thousand',
  minPlayers: 2,
  maxPlayers: 4,
  variants: ['classic'],
  sanitizeRules(_v, raw) {
    const r = isObj(raw) ? raw : {};
    return { bidStep: r.bidStep === 10 ? 10 : 5, barrel: r.barrel !== false, bolts: r.bolts !== false, dump555: r.dump555 === true };
  },
  create: (players, seed, _v, rules) => thousand.newGame({ players, seed, rules: rules as Partial<thousand.ThousandRules> }),
  apply: thousand.applyAction,
  view: thousand.viewFor,
  awaiting: (s) => (s.phase === 'bidding' || s.phase === 'prikup' || s.phase === 'playing' ? [s.turn] : []),
  auto: (s, seat, rng) => thousand.chooseBotAction(s, seat, 'normal', rng),
  paused: (s) => s.phase === 'dealOver',
  next: (s) => thousand.applyAction(s, { type: 'nextDeal', player: 0 }),
  finished: (s) => s.phase === 'finished',
  outcome(s) {
    const place = ranked(s.players.map((p, seat) => ({ seat, score: seat === s.winner ? 1e9 : p.score })), 'high');
    return s.players.map((p, seat) => ({ seat, result: seat === s.winner ? 'win' : 'loss', place: place.get(seat)!, score: p.score, team: null }));
  },
  parseAction(raw, seat) {
    if (!isObj(raw)) return null;
    switch (raw.type) {
      case 'bid': {
        const amount = smallInt(raw.amount, 100, 400);
        return amount !== null ? { type: 'bid', player: seat, amount } : null;
      }
      case 'pass':
        return { type: 'pass', player: seat };
      case 'distribute': {
        const cards = parseCards(raw.cards, 4);
        const bid = smallInt(raw.bid, 100, 400);
        return cards && bid !== null ? { type: 'distribute', player: seat, cards, bid } : null;
      }
      case 'play': {
        const card = parseCard(raw.card);
        return card ? { type: 'play', player: seat, card } : null;
      }
      default:
        return null;
    }
  },
};

export const ONLINE_GAMES: Record<OnlineGameId, OnlineGame<any, any, any>> = {
  durak: durakGame,
  kozel: kozelGame,
  game108: g108Game,
  thousand: thousandGame,
};

export function isOnlineGameId(x: unknown): x is OnlineGameId {
  return typeof x === 'string' && x in ONLINE_GAMES;
}
