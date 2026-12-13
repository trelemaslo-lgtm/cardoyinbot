import type { Card } from '../cards';
import { effSuit, isTrump, legalCards, points, power, teamOf, trickWinner, type KozelAction, type KozelState } from './engine';

export type KozelBotLevel = 'easy' | 'normal';

const cheapest = (cards: Card[], s: KozelState) =>
  cards.slice().sort((a, b) => points(a) - points(b) || power(a, s.trump) - power(b, s.trump))[0]!;
const richest = (cards: Card[], s: KozelState) =>
  cards.slice().sort((a, b) => points(b) - points(a) || power(a, s.trump) - power(b, s.trump))[0]!;

/** Heuristic player: wins valuable tricks cheaply, feeds points to a partner who is winning, saves trumps. */
export function chooseBotAction(s: KozelState, seat: number, level: KozelBotLevel, rng: () => number): KozelAction | null {
  if (s.phase === 'dealOver') return null;
  const legal = legalCards(s, seat);
  if (!legal.length) return null;
  const play = (card: Card): KozelAction => ({ type: 'play', player: seat, card });
  if (level === 'easy' && rng() < 0.45) return play(legal[Math.floor(rng() * legal.length)]!);

  const t = s.trump;
  if (s.trick.length === 0) {
    // Lead a plain ace (likely to win), else a strong trump if we hold many, else the cheapest plain card.
    const aces = legal.filter((c) => !isTrump(c, t) && c.rank === 14);
    if (aces.length) return play(aces[0]!);
    const trumps = legal.filter((c) => isTrump(c, t));
    if (trumps.length >= 4) return play(trumps.sort((a, b) => power(b, t) - power(a, t))[0]!);
    const plain = legal.filter((c) => !isTrump(c, t));
    return play(cheapest(plain.length ? plain : legal, s));
  }

  const winner = trickWinner(s.trick, t);
  const last = s.trick.length === 3;
  const partnerWinning = teamOf(winner) === teamOf(seat);
  const trickPts = s.trick.reduce((n, x) => n + points(x.card), 0);
  const winningCard = s.trick.find((x) => x.seat === winner)!.card;
  const beats = (c: Card) => trickWinner([...s.trick, { seat, card: c }], t) === seat;

  if (partnerWinning) {
    const safe = last || (isTrump(winningCard, t) && power(winningCard, t) >= 100) || (winningCard.rank === 14 && effSuit(winningCard, t) !== 'trump');
    const nonTrump = legal.filter((c) => !isTrump(c, t));
    if (safe) return play(richest(nonTrump.length ? nonTrump : legal, s));
    return play(cheapest(legal, s));
  }

  const winners = legal.filter(beats).sort((a, b) => power(a, t) - power(b, t) + (points(a) - points(b)) * 0.01);
  if (winners.length && (last || trickPts >= 10 || !isTrump(winners[0]!, t))) {
    return play(winners[0]!);
  }
  return play(cheapest(legal, s));
}
