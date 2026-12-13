/** Engine-level card model. Pure data, no rendering concerns. */
export const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'] as const;
export type Suit = (typeof SUITS)[number];

/** Numeric rank: 6..10, J=11, Q=12, K=13, A=14. */
export type Rank = 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export interface Card {
  suit: Suit;
  rank: Rank;
}

const SUIT_CODE: Record<Suit, string> = { spades: 'S', hearts: 'H', diamonds: 'D', clubs: 'C' };

/** Stable string id, e.g. "14S" (ace of spades). */
export function cardId(c: Card): string {
  return `${c.rank}${SUIT_CODE[c.suit]}`;
}

export function sameCard(a: Card, b: Card): boolean {
  return a.suit === b.suit && a.rank === b.rank;
}

/** Standard 36-card deck (6 through ace). */
export function deck36(): Card[] {
  const out: Card[] = [];
  for (const suit of SUITS) for (let r = 6; r <= 14; r++) out.push({ suit, rank: r as Rank });
  return out;
}

/** Deterministic PRNG (mulberry32) so games are reproducible from a seed in tests and on the server. */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
