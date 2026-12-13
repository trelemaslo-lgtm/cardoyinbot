import type { Card, Suit } from '@card-arena/game-engines';
import type { Rank as UiRank } from '@card-arena/ui';
import { tr } from '../i18n';

const RANK: Record<number, UiRank> = { 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

export function uiRank(c: Card): UiRank {
  return RANK[c.rank]!;
}

export function key(c: Card): string {
  return `${c.rank}-${c.suit}`;
}

export function same(a: Card, b: Card): boolean {
  return a.rank === b.rank && a.suit === b.suit;
}

const SUIT_ORDER: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];

/** Hand order: plain suits first (alternating colours), trumps last; ascending rank inside a suit. */
export function sortHand(hand: Card[], trump: Suit): Card[] {
  const order = SUIT_ORDER.filter((s) => s !== trump).concat(trump);
  return hand.slice().sort((a, b) => order.indexOf(a.suit) - order.indexOf(b.suit) || a.rank - b.rank);
}

export const SUIT_NAME: Record<Suit, string> = { spades: tr('пики'), hearts: tr('черви'), diamonds: tr('бубны'), clubs: tr('трефы') };
export const SUIT_SYMBOL: Record<Suit, string> = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' };

/** Setup page of the play-vs-bots mode for each game. */
export const BOT_PATH: Record<string, string> = { durak: '/bot', kozel: '/bot/kozel', game108: '/bot/108', thousand: '/bot/1000' };
