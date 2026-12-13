import { SUITS, type Card } from '../cards';
import {
  cardPoints, declaresMarriage, legalCards, MARRIAGE, marriagesIn, maxBid, order, trickWinner,
  type ThousandAction, type ThousandState,
} from './engine';

export type ThousandBotLevel = 'easy' | 'normal';

/** Rough number of points a hand should collect as declarer (cards it will win + marriages + прикуп luck). */
export function estimateHand(hand: Card[]): number {
  let v = 0;
  for (const s of SUITS) {
    const suit = hand.filter((c) => c.suit === s);
    const has = (r: number) => suit.some((c) => c.rank === r);
    if (has(14)) v += 11 + 4;
    if (has(10)) v += has(14) ? 10 + 3 : suit.length >= 3 ? 6 : 2;
    if (suit.length >= 4) v += 6;
  }
  v += marriagesIn(hand).reduce((n, s) => n + MARRIAGE[s], 0);
  return v + 25;
}

const isRich = (c: Card) => c.rank === 14 || c.rank === 10;

export function chooseBotAction(s: ThousandState, seat: number, level: ThousandBotLevel, rng: () => number): ThousandAction | null {
  if (s.turn !== seat) return null;
  const hand = s.players[seat]!.hand;
  const step = s.rules.bidStep;

  if (s.phase === 'bidding') {
    const noise = level === 'easy' ? (rng() - 0.5) * 50 : 0;
    const limit = Math.min(maxBid(s.rules, hand), Math.floor((estimateHand(hand) + noise) / step) * step);
    const next = s.bid + step;
    return next <= limit ? { type: 'bid', player: seat, amount: next } : { type: 'pass', player: seat };
  }

  if (s.phase === 'prikup') {
    const need = s.active.length === 2 ? s.prikupShown.length : s.active.length - 1;
    const keep = new Set(marriagesIn(hand).flatMap((suit) => hand.filter((c) => c.suit === suit && (c.rank === 12 || c.rank === 13))));
    const suitLen = (c: Card) => hand.filter((h) => h.suit === c.suit).length;
    // 2 players: bury points safely; 3 players: hand the cheapest cards to opponents.
    const giveScore = (c: Card) =>
      s.active.length === 2 ? (keep.has(c) ? 99 : -cardPoints(c) * (c.rank === 14 ? 0 : 1) + suitLen(c) * 2) : (keep.has(c) ? 99 : 0) + order(c) * 3 + (isRich(c) ? 20 : 0) + suitLen(c);
    const cards = hand.slice().sort((a, b) => giveScore(a) - giveScore(b)).slice(0, need);
    const rest = hand.filter((c) => !cards.includes(c));
    const est = Math.floor(estimateHand(rest) / step) * step - 20;
    const bid = Math.max(s.bid, Math.min(est, maxBid(s.rules, rest)));
    return { type: 'distribute', player: seat, cards, bid: level === 'easy' ? s.bid : bid };
  }

  if (s.phase !== 'playing') return null;
  const legal = legalCards(s, seat);
  const play = (card: Card): ThousandAction => ({ type: 'play', player: seat, card });
  if (level === 'easy' && rng() < 0.4) return play(legal[Math.floor(rng() * legal.length)]!);
  const cheapest = (cs: Card[]) => cs.slice().sort((a, b) => cardPoints(a) - cardPoints(b) || order(a) - order(b))[0]!;
  const richest = (cs: Card[]) => cs.slice().sort((a, b) => cardPoints(b) - cardPoints(a))[0]!;

  if (!s.trick.length) {
    const marriage = legal.find((c) => declaresMarriage(s, seat, c));
    if (marriage) {
      // Declare the most valuable marriage, leading the king (keeps the queen for later).
      const best = legal.filter((c) => declaresMarriage(s, seat, c)).sort((a, b) => MARRIAGE[b.suit] - MARRIAGE[a.suit] || b.rank - a.rank)[0]!;
      return play(best);
    }
    const aces = legal.filter((c) => c.rank === 14);
    if (aces.length) return play(aces[0]!);
    const tens = legal.filter((c) => c.rank === 10 && s.lastTrick !== null);
    if (tens.length && s.trump && hand.filter((c) => c.suit === s.trump).length >= 3) return play(tens[0]!);
    // Avoid breaking an unannounced marriage.
    const free = legal.filter((c) => !((c.rank === 12 || c.rank === 13) && marriagesIn(hand).includes(c.suit)));
    return play(cheapest(free.length ? free : legal));
  }

  const winner = trickWinner(s.trick, s.trump);
  const last = s.trick.length === s.active.length - 1;
  const ally = seat !== s.declarer && winner !== s.declarer;
  const declarerPlayed = s.trick.some((t) => t.seat === s.declarer);
  if (ally && (last || declarerPlayed)) return play(richest(legal));
  const beats = legal.filter((c) => trickWinner([...s.trick, { seat, card: c }], s.trump) === seat);
  const trickPts = s.trick.reduce((n, t) => n + cardPoints(t.card), 0);
  if (beats.length && (last || trickPts >= 10 || beats.some((c) => c.rank === 14))) {
    const sorted = beats.sort((a, b) => order(a) - order(b));
    return play(last ? sorted[0]! : sorted[sorted.length - 1]!);
  }
  return play(cheapest(legal));
}
