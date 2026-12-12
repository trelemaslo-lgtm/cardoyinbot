export const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'] as const;
export type Suit = (typeof SUITS)[number];
export const RANKS = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'] as const;
export type Rank = (typeof RANKS)[number];

export const SUIT_SYMBOL: Record<Suit, string> = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' };

/** Russian rank labels: В (валет), Д (дама), К (король), Т (туз). */
export const RANK_LABEL_RU: Record<Rank, string> = {
  '6': '6', '7': '7', '8': '8', '9': '9', '10': '10', J: 'В', Q: 'Д', K: 'К', A: 'Т',
};

export function suitColor(suit: Suit, fourColor: boolean): string {
  if (fourColor) return { spades: '#111827', hearts: '#dc2626', diamonds: '#2563eb', clubs: '#15803d' }[suit];
  return suit === 'hearts' || suit === 'diamonds' ? '#c8102e' : '#111827';
}
