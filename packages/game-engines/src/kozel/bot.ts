import type { Card, Suit } from '../cards';
import { beatsSet, fourOfSuit, order, outOfTurnClaimant, points, teamOf, type KozelAction, type KozelState } from './engine';

export type KozelBotLevel = 'easy' | 'normal';

function combos<T>(items: T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (items.length < k) return [];
  const [first, ...rest] = items;
  return [...combos(rest, k - 1).map((c) => [first!, ...c]), ...combos(rest, k)];
}

/** How much a card is worth keeping: trumps and high cards are strength for later rounds. */
const keepValue = (c: Card, trump: Suit) => order(c) + (c.suit === trump ? 9 : 0);
const sum = (cs: Card[], f: (c: Card) => number) => cs.reduce((n, c) => n + f(c), 0);

/** The bot's move for `seat`, or null when it is not its move. Also claims a four-of-a-suit lead out of turn. */
export function chooseBotAction(s: KozelState, seat: number, level: KozelBotLevel, rng: () => number): KozelAction | null {
  if (s.phase !== 'playing') return null;
  const hand = s.hands[seat]!;
  const t = s.trump;

  if (!s.plays.length) {
    if (fourOfSuit(hand) && (seat === s.leader || outOfTurnClaimant(s) === seat)) return { type: 'lead', player: seat, cards: hand.slice() };
    if (seat !== s.leader) return null;
    if (level === 'easy' && rng() < 0.5) return { type: 'lead', player: seat, cards: [hand[Math.floor(rng() * hand.length)]!] };
    // Lead a non-trump ace (with the ten of that suit if we have it), otherwise the cheapest weak card.
    const aces = hand.filter((c) => c.rank === 14 && c.suit !== t);
    if (aces.length) {
      const ace = aces[0]!;
      const ten = hand.find((c) => c.suit === ace.suit && c.rank === 10);
      return { type: 'lead', player: seat, cards: ten ? [ace, ten] : [ace] };
    }
    const plain = hand.filter((c) => c.suit !== t);
    const pool = plain.length ? plain : hand;
    const card = pool.slice().sort((a, b) => points(a) - points(b) || keepValue(a, t) - keepValue(b, t))[0]!;
    return { type: 'lead', player: seat, cards: [card] };
  }

  if (s.turn !== seat) return null;
  const need = s.plays[0]!.cards.length;
  const target = s.plays[s.winning]!.cards;
  const winnerSeat = s.plays[s.winning]!.seat;
  const options = combos(hand, need);
  const beating = options.filter((c) => beatsSet(c, target, t));
  const cheapestDiscard = () => options.sort((a, b) => sum(a, points) - sum(b, points) || sum(a, (c) => keepValue(c, t)) - sum(b, (c) => keepValue(c, t)))[0]!;
  const discard = (cards: Card[]): KozelAction => ({ type: 'discard', player: seat, cards });
  const beat = (cards: Card[]): KozelAction => ({ type: 'beat', player: seat, cards });

  if (level === 'easy' && rng() < 0.4) {
    return beating.length && rng() < 0.5 ? beat(beating[Math.floor(rng() * beating.length)]!) : discard(options[Math.floor(rng() * options.length)]!);
  }

  const last = s.plays.length === s.players - 1;
  const tablePts = s.plays.reduce((n, p) => n + sum(p.cards, points), 0);
  const partnerWinning = teamOf(winnerSeat) === teamOf(seat);
  const opponentsAfter = Array.from({ length: s.players - 1 }, (_, i) => (s.leader + i + 1) % s.players).filter((p, i) => i >= s.plays.length - 1 + 1 && teamOf(p) !== teamOf(seat) && p !== seat);

  if (partnerWinning) {
    // Feed points to a partner whose set nobody after us can beat (or when we are last).
    const safe = last || opponentsAfter.length === 0;
    if (safe) return discard(options.sort((a, b) => sum(b, points) - sum(a, points) || sum(a, (c) => keepValue(c, t)) - sum(b, (c) => keepValue(c, t)))[0]!);
    return discard(cheapestDiscard());
  }

  if (beating.length) {
    // Cheapest way to win; our own cards come back to us when we win, so only spent strength matters.
    const best = beating.sort((a, b) => sum(a, (c) => keepValue(c, t)) - sum(b, (c) => keepValue(c, t)))[0]!;
    const cost = sum(best, (c) => (c.suit === t ? 6 : 0) + order(c) / 2);
    const gain = tablePts + sum(best, points);
    if (last || gain >= cost || gain >= 10 || s.stock.length === 0) return beat(best);
  }
  return discard(cheapestDiscard());
}
