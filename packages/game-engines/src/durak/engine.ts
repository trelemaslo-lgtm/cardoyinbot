import { cardId, createRng, deck36, sameCard, shuffle, type Card, type Suit } from '../cards';
import { normalizeRules, type DurakRules } from './rules';

/**
 * Дурак (подкидной / переводной) — pure, deterministic state machine.
 *
 * Every function here is free of I/O so the exact same code can run in the browser (vs-bot mode)
 * and inside a Durable Object (online mode, server-authoritative). `applyAction` never mutates
 * its input and throws `DurakError` for any illegal move, so a server can reject cheating clients
 * simply by calling it.
 */

export interface DurakPlayer {
  id: string;
  hand: Card[];
  /** Left the game (no cards while the deck is empty). */
  out: boolean;
}

export interface TablePair {
  attack: Card;
  defense: Card | null;
}

export interface DurakState {
  rules: DurakRules;
  players: DurakPlayer[];
  /** Draw pile. Index 0 is drawn first; the last card is the face-up trump card. */
  deck: Card[];
  trump: Suit;
  trumpCard: Card;
  discardCount: number;
  table: TablePair[];
  /** Index of the main attacker (the player who opens the bout). */
  attacker: number;
  defender: number;
  /** Defender has declared "беру"; attackers may still throw in up to the limit. */
  taking: boolean;
  /** Attackers who are done adding cards for the current table state. */
  passed: number[];
  /** Max attack cards this bout (min of the bout cap and the defender's hand at bout start). */
  boutLimit: number;
  boutNo: number;
  phase: 'playing' | 'finished';
  /** Indices in the order they got rid of their cards. */
  finishedOrder: number[];
  /** Index of the дурак, or null for a draw. Only meaningful when phase === 'finished'. */
  loser: number | null;
  /** Result of the most recent bout, for UI feedback. */
  lastBout: { result: 'discarded' | 'taken'; defender: number } | null;
}

export type DurakAction =
  | { type: 'attack'; player: number; card: Card }
  | { type: 'defend'; player: number; attackIndex: number; card: Card }
  | { type: 'transfer'; player: number; card: Card }
  | { type: 'take'; player: number }
  | { type: 'pass'; player: number };

export type DurakErrorCode =
  | 'game_over'
  | 'not_your_turn'
  | 'card_not_in_hand'
  | 'rank_not_on_table'
  | 'bout_limit'
  | 'defender_cannot_cover'
  | 'already_defended'
  | 'does_not_beat'
  | 'transfer_not_allowed'
  | 'cannot_take'
  | 'cannot_pass'
  | 'bad_index';

export class DurakError extends Error {
  constructor(readonly code: DurakErrorCode, message?: string) {
    super(message ?? code);
  }
}

// ------------------------------------------------------------------ helpers

export function beats(attack: Card, defense: Card, trump: Suit): boolean {
  if (defense.suit === attack.suit) return defense.rank > attack.rank;
  return defense.suit === trump && attack.suit !== trump;
}

function clone(s: DurakState): DurakState {
  return {
    ...s,
    players: s.players.map((p) => ({ ...p, hand: p.hand.slice() })),
    deck: s.deck.slice(),
    table: s.table.map((t) => ({ ...t })),
    passed: s.passed.slice(),
    finishedOrder: s.finishedOrder.slice(),
  };
}

/** Next player clockwise after `from` who is still in the game (never returns `from` unless alone). */
export function nextActive(s: DurakState, from: number): number {
  const n = s.players.length;
  for (let k = 1; k <= n; k++) {
    const j = (from + k) % n;
    if (!s.players[j]!.out) return j;
  }
  return from;
}

function activeCount(s: DurakState): number {
  return s.players.filter((p) => !p.out).length;
}

/** Players allowed to attack / throw in this bout. */
export function attackerSeats(s: DurakState): number[] {
  const others = s.players.map((_, i) => i).filter((i) => i !== s.defender && !s.players[i]!.out);
  if (s.rules.throwIn === 'all') return others;
  const right = nextActive(s, s.defender);
  return [...new Set([s.attacker, right])].filter((i) => i !== s.defender && !s.players[i]!.out);
}

function tableRanks(s: DurakState): Set<number> {
  const r = new Set<number>();
  for (const t of s.table) {
    r.add(t.attack.rank);
    if (t.defense) r.add(t.defense.rank);
  }
  return r;
}

function undefendedCount(s: DurakState): number {
  return s.table.filter((t) => !t.defense).length;
}

/** Can one more attack card be placed (ignoring which card)? */
function roomForAttack(s: DurakState): boolean {
  if (s.table.length >= s.boutLimit) return false;
  // Never more uncovered cards than the defender could possibly cover.
  const defHand = s.players[s.defender]!.hand.length;
  return undefendedCount(s) < defHand;
}

function canAttackWith(s: DurakState, player: number, card: Card): DurakErrorCode | null {
  if (s.phase !== 'playing') return 'game_over';
  if (!attackerSeats(s).includes(player)) return 'not_your_turn';
  if (!s.players[player]!.hand.some((c) => sameCard(c, card))) return 'card_not_in_hand';
  if (s.table.length === 0) {
    if (player !== s.attacker) return 'not_your_turn';
    return null;
  }
  if (!roomForAttack(s)) return s.table.length >= s.boutLimit ? 'bout_limit' : 'defender_cannot_cover';
  if (!tableRanks(s).has(card.rank)) return 'rank_not_on_table';
  return null;
}

function canTransferWith(s: DurakState, player: number, card: Card): DurakErrorCode | null {
  if (s.phase !== 'playing') return 'game_over';
  if (s.rules.variant !== 'perevodnoy') return 'transfer_not_allowed';
  if (player !== s.defender || s.taking) return 'not_your_turn';
  if (!s.players[player]!.hand.some((c) => sameCard(c, card))) return 'card_not_in_hand';
  if (s.table.length === 0 || s.table.some((t) => t.defense)) return 'transfer_not_allowed';
  if (!s.table.every((t) => t.attack.rank === card.rank)) return 'transfer_not_allowed';
  const next = nextActive(s, s.defender);
  if (next === s.defender) return 'transfer_not_allowed';
  // The new defender must be able to cover every card, and the bout cap still applies.
  if (s.players[next]!.hand.length < s.table.length + 1) return 'transfer_not_allowed';
  if (s.table.length + 1 > s.rules.maxBoutCards) return 'transfer_not_allowed';
  if (s.boutNo === 1 && s.table.length + 1 > s.rules.firstBoutLimit) return 'transfer_not_allowed';
  return null;
}

// ------------------------------------------------------------------ setup

export interface NewGameOptions {
  playerIds: string[];
  rules?: Partial<DurakRules>;
  seed: number;
}

export function newGame({ playerIds, rules: partial, seed }: NewGameOptions): DurakState {
  const rules = normalizeRules(partial);
  if (playerIds.length < 2 || playerIds.length > 6) throw new Error('Дурак needs 2–6 players');
  const rng = createRng(seed);
  const deck = shuffle(deck36(), rng);
  const players: DurakPlayer[] = playerIds.map((id) => ({ id, hand: [], out: false }));
  // Bottom card of the pack decides trump; deal from the top, one card at a time.
  const trumpCard = deck[deck.length - 1]!;
  for (let round = 0; round < rules.handSize; round++) {
    for (const p of players) p.hand.push(deck.shift()!);
  }

  // First attacker: holder of the lowest trump. Nobody has a trump → the first seat.
  let attacker = 0;
  let lowest = 99;
  players.forEach((p, i) => {
    for (const c of p.hand) {
      if (c.suit === trumpCard.suit && c.rank < lowest) {
        lowest = c.rank;
        attacker = i;
      }
    }
  });

  const state: DurakState = {
    rules,
    players,
    deck,
    trump: trumpCard.suit,
    trumpCard,
    discardCount: 0,
    table: [],
    attacker,
    defender: (attacker + 1) % players.length,
    taking: false,
    passed: [],
    boutLimit: 0,
    boutNo: 1,
    phase: 'playing',
    finishedOrder: [],
    loser: null,
    lastBout: null,
  };
  state.boutLimit = computeBoutLimit(state);
  return state;
}

function computeBoutLimit(s: DurakState): number {
  const cap = s.boutNo === 1 ? s.rules.firstBoutLimit : s.rules.maxBoutCards;
  return Math.min(cap, s.players[s.defender]!.hand.length);
}

// ------------------------------------------------------------------ actions

function removeFromHand(p: DurakPlayer, card: Card) {
  const i = p.hand.findIndex((c) => sameCard(c, card));
  p.hand.splice(i, 1);
}

export function applyAction(prev: DurakState, action: DurakAction): DurakState {
  if (prev.phase !== 'playing') throw new DurakError('game_over');
  if (!Number.isInteger(action.player) || action.player < 0 || action.player >= prev.players.length) {
    throw new DurakError('bad_index');
  }
  const s = clone(prev);
  const me = s.players[action.player]!;

  switch (action.type) {
    case 'attack': {
      const err = canAttackWith(s, action.player, action.card);
      if (err) throw new DurakError(err);
      removeFromHand(me, action.card);
      s.table.push({ attack: action.card, defense: null });
      s.passed = [];
      break;
    }
    case 'defend': {
      if (action.player !== s.defender || s.taking) throw new DurakError('not_your_turn');
      const pair = s.table[action.attackIndex];
      if (!pair) throw new DurakError('bad_index');
      if (pair.defense) throw new DurakError('already_defended');
      if (!me.hand.some((c) => sameCard(c, action.card))) throw new DurakError('card_not_in_hand');
      if (!beats(pair.attack, action.card, s.trump)) throw new DurakError('does_not_beat');
      removeFromHand(me, action.card);
      pair.defense = action.card;
      s.passed = [];
      break;
    }
    case 'transfer': {
      const err = canTransferWith(s, action.player, action.card);
      if (err) throw new DurakError(err);
      removeFromHand(me, action.card);
      s.table.push({ attack: action.card, defense: null });
      s.attacker = s.defender;
      s.defender = nextActive(s, s.defender);
      s.passed = [];
      s.boutLimit = Math.max(s.table.length, computeBoutLimit(s));
      break;
    }
    case 'take': {
      if (action.player !== s.defender || s.taking || undefendedCount(s) === 0) throw new DurakError('cannot_take');
      s.taking = true;
      s.passed = [];
      break;
    }
    case 'pass': {
      if (!attackerSeats(s).includes(action.player) || s.table.length === 0 || s.passed.includes(action.player)) {
        throw new DurakError('cannot_pass');
      }
      s.passed.push(action.player);
      break;
    }
  }

  return settle(s);
}

/** Can this attacker still add any card right now? */
function hasThrowIn(s: DurakState, player: number): boolean {
  if (!roomForAttack(s)) return false;
  const ranks = tableRanks(s);
  return s.players[player]!.hand.some((c) => ranks.has(c.rank));
}

/**
 * Ends the bout once nobody can or wants to add cards and the defender is done
 * (covered everything, or declared "беру").
 */
function settle(s: DurakState): DurakState {
  if (s.table.length === 0) return s;
  const defenderDone = s.taking || undefendedCount(s) === 0;
  if (!defenderDone) return s;
  const waiting = attackerSeats(s).filter((p) => !s.passed.includes(p) && hasThrowIn(s, p));
  if (waiting.length > 0) return s;
  return endBout(s);
}

function endBout(s: DurakState): DurakState {
  const cards = s.table.flatMap((t) => (t.defense ? [t.attack, t.defense] : [t.attack]));
  const defender = s.defender;
  const took = s.taking;
  if (took) s.players[defender]!.hand.push(...cards);
  else s.discardCount += cards.length;
  s.table = [];
  s.lastBout = { result: took ? 'taken' : 'discarded', defender };

  // Refill: main attacker first, then the other players clockwise, defender last.
  const order: number[] = [s.attacker];
  for (let j = nextActive(s, s.attacker); j !== s.attacker; j = nextActive(s, j)) {
    if (j !== defender) order.push(j);
  }
  if (!order.includes(defender)) order.push(defender);
  for (const i of order) {
    const p = s.players[i]!;
    while (p.hand.length < s.rules.handSize && s.deck.length > 0) p.hand.push(s.deck.shift()!);
  }

  // With the deck exhausted, anyone without cards leaves the game.
  if (s.deck.length === 0) {
    for (const i of order) {
      const p = s.players[i]!;
      if (!p.out && p.hand.length === 0) {
        p.out = true;
        s.finishedOrder.push(i);
      }
    }
  }

  const remaining = s.players.map((p, i) => (p.out ? -1 : i)).filter((i) => i >= 0);
  if (remaining.length <= 1) {
    s.phase = 'finished';
    s.loser = remaining.length === 1 ? remaining[0]! : null; // nobody left with cards → draw
    s.taking = false;
    s.passed = [];
    return s;
  }

  // Next bout: after a successful defence the defender attacks; after "беру" the turn skips them.
  s.attacker = took || s.players[defender]!.out ? nextActive(s, defender) : defender;
  s.defender = nextActive(s, s.attacker);
  s.taking = false;
  s.passed = [];
  s.boutNo += 1;
  s.boutLimit = computeBoutLimit(s);
  return s;
}

// ------------------------------------------------------------------ legal moves & views

export interface LegalMoves {
  attack: Card[];
  defend: { attackIndex: number; cards: Card[] }[];
  transfer: Card[];
  canTake: boolean;
  canPass: boolean;
}

export function legalMoves(s: DurakState, player: number): LegalMoves {
  const none: LegalMoves = { attack: [], defend: [], transfer: [], canTake: false, canPass: false };
  if (s.phase !== 'playing' || s.players[player]!.out) return none;
  const hand = s.players[player]!.hand;
  const moves: LegalMoves = { ...none };

  if (attackerSeats(s).includes(player) && !(s.table.length > 0 && s.passed.includes(player))) {
    moves.attack = hand.filter((c) => canAttackWith(s, player, c) === null);
    moves.canPass = s.table.length > 0;
  }
  if (player === s.defender && !s.taking) {
    moves.defend = s.table
      .map((t, attackIndex) => ({ attackIndex, cards: t.defense ? [] : hand.filter((c) => beats(t.attack, c, s.trump)) }))
      .filter((d) => d.cards.length > 0);
    moves.transfer = hand.filter((c) => canTransferWith(s, player, c) === null);
    moves.canTake = undefendedCount(s) > 0;
  }
  return moves;
}

export function hasAnyMove(m: LegalMoves): boolean {
  return m.attack.length > 0 || m.defend.length > 0 || m.transfer.length > 0 || m.canTake || m.canPass;
}

/** What a single player is allowed to see. Opponents' hands are reduced to counts. */
export interface DurakView {
  me: number;
  hand: Card[];
  players: { id: string; cards: number; out: boolean }[];
  trump: Suit;
  /** The face-up bottom card is public information while it is still in the pack. */
  trumpCard: Card | null;
  deckCount: number;
  discardCount: number;
  table: TablePair[];
  attacker: number;
  defender: number;
  taking: boolean;
  passed: number[];
  boutLimit: number;
  boutNo: number;
  phase: DurakState['phase'];
  loser: number | null;
  finishedOrder: number[];
  lastBout: DurakState['lastBout'];
  legal: LegalMoves;
}

export function viewFor(s: DurakState, me: number): DurakView {
  return {
    me,
    hand: s.players[me]!.hand.slice(),
    players: s.players.map((p) => ({ id: p.id, cards: p.hand.length, out: p.out })),
    trump: s.trump,
    trumpCard: s.deck.length > 0 ? s.trumpCard : null,
    deckCount: s.deck.length,
    discardCount: s.discardCount,
    table: s.table.map((t) => ({ ...t })),
    attacker: s.attacker,
    defender: s.defender,
    taking: s.taking,
    passed: s.passed.slice(),
    boutLimit: s.boutLimit,
    boutNo: s.boutNo,
    phase: s.phase,
    loser: s.loser,
    finishedOrder: s.finishedOrder.slice(),
    lastBout: s.lastBout,
    legal: legalMoves(s, me),
  };
}

/** Total cards in play — always 36. Used by tests as a conservation invariant. */
export function countCards(s: DurakState): number {
  return (
    s.deck.length +
    s.discardCount +
    s.table.reduce((n, t) => n + (t.defense ? 2 : 1), 0) +
    s.players.reduce((n, p) => n + p.hand.length, 0)
  );
}

export { cardId };
