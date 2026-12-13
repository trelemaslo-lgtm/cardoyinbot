import { SUITS, type Card, type Suit } from '../cards';
import { HAND_POINTS, legalCards, matches, nextActive, type G108Action, type G108State } from './engine';

export type G108BotLevel = 'easy' | 'normal';

function bestSuit(hand: Card[], except?: Card): Suit {
  const rest = except ? hand.filter((c) => c !== except) : hand;
  const score = (s: Suit) => rest.filter((c) => c.suit === s && c.rank !== 12).reduce((n, c) => n + 1 + HAND_POINTS[c.rank]! / 20, 0);
  return SUITS.slice().sort((a, b) => score(b) - score(a))[0]!;
}

/**
 * Sheds expensive cards first, hits a nearly-empty next player with 6/7, keeps queens as a last resort,
 * and only plays an 8 when it can cover it.
 */
export function chooseBotAction(s: G108State, seat: number, level: G108BotLevel, rng: () => number): G108Action | null {
  if (s.phase !== 'playing' || s.turn !== seat) return null;
  const hand = s.players[seat]!.hand;
  const legal = legalCards(s, seat);
  if (!legal.length) {
    if (!s.drew || s.mustCover) return { type: 'draw', player: seat };
    return { type: 'pass', player: seat };
  }
  const play = (card: Card): G108Action =>
    card.rank === 12 ? { type: 'play', player: seat, card, suit: bestSuit(hand, card) } : { type: 'play', player: seat, card };
  if (level === 'easy' && rng() < 0.5) return play(legal[Math.floor(rng() * legal.length)]!);

  const victim = s.players[nextActive(s, seat)]!;
  const canCover8 = (c: Card) => hand.some((o) => o !== c && (o.rank === 12 || o.suit === c.suit || o.rank === 8));
  const score = (c: Card) => {
    let v = HAND_POINTS[c.rank]!;
    if (c.rank === 12) v = hand.length === 1 ? 100 : -30; // finishing on a queen is a bonus; otherwise keep it
    if (c.rank === 8) v = canCover8(c) ? v + 4 : -50;
    if ((c.rank === 6 || c.rank === 7) && victim.hand.length <= 2) v += 15;
    if (c.rank === 14) v += 2;
    // Prefer staying in a suit we hold more of, so the next turn is easier.
    v += hand.filter((o) => o !== c && (o.suit === c.suit || o.rank === c.rank)).length * 1.5;
    return v;
  };
  return play(legal.slice().sort((a, b) => score(b) - score(a))[0]!);
}

