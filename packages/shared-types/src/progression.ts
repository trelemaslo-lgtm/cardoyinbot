/**
 * XP → level curve shared by client (display) and server (authoritative).
 * The same formula is implemented in SQL (`public.level_for_xp`) — keep in sync.
 *
 * XP required to *reach* level L (L >= 1): 50 * (L - 1) * L
 *   L1: 0, L2: 100, L3: 300, L4: 600, L5: 1000 ...
 */
export const MAX_LEVEL = 100;

export function xpForLevel(level: number): number {
  const l = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level)));
  return 50 * (l - 1) * l;
}

export function levelForXp(xp: number): number {
  if (!Number.isFinite(xp) || xp <= 0) return 1;
  // Solve 50 L^2 - 50 L - xp = 0
  const l = Math.floor((1 + Math.sqrt(1 + (4 * xp) / 50)) / 2);
  return Math.max(1, Math.min(MAX_LEVEL, l));
}

export function levelProgress(xp: number): { level: number; current: number; needed: number; ratio: number } {
  const level = levelForXp(xp);
  if (level >= MAX_LEVEL) return { level, current: 0, needed: 0, ratio: 1 };
  const base = xpForLevel(level);
  const next = xpForLevel(level + 1);
  const current = xp - base;
  const needed = next - base;
  return { level, current, needed, ratio: needed > 0 ? current / needed : 1 };
}

export const LEAGUES = [
  { id: 'bronze', title: 'Бронза', minRating: 0 },
  { id: 'silver', title: 'Серебро', minRating: 1100 },
  { id: 'gold', title: 'Золото', minRating: 1300 },
  { id: 'platinum', title: 'Платина', minRating: 1500 },
  { id: 'diamond', title: 'Бриллиант', minRating: 1700 },
  { id: 'master', title: 'Мастер', minRating: 1900 },
] as const;
export type LeagueId = (typeof LEAGUES)[number]['id'];

export function leagueForRating(rating: number): (typeof LEAGUES)[number] {
  let current: (typeof LEAGUES)[number] = LEAGUES[0];
  for (const l of LEAGUES) if (rating >= l.minRating) current = l;
  return current;
}
