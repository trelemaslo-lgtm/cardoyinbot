/**
 * CardCoin (CC), Premium, avatar frames, titles, emotes and tiered achievements.
 *
 * CardCoin is earned in the game (online games, daily bonus, invited friends, achievements) or bought with
 * Telegram Stars. It buys cosmetics and Premium only: it cannot be transferred, cashed out or bet, and no
 * game result depends on it. Prices and rewards here are display copies: the database is authoritative
 * (0006_economy.sql, 0007_payments.sql).
 */

export const AVATAR_FRAMES = ['none', 'frame-silver', 'frame-neon', 'frame-gold', 'frame-royal', 'frame-diamond'] as const;
export type AvatarFrame = (typeof AVATAR_FRAMES)[number];

export const AVATAR_FRAME_INFO: Record<AvatarFrame, { title: string; price?: number; premium?: boolean }> = {
  none: { title: 'Без рамки' },
  'frame-silver': { title: 'Серебро', price: 400 },
  'frame-neon': { title: 'Неон', price: 700 },
  'frame-gold': { title: 'Золото', premium: true },
  'frame-royal': { title: 'Корона', premium: true },
  'frame-diamond': { title: 'Бриллиант', premium: true },
};

export const TITLES = [
  'none', 'title-rookie', 'title-strategist', 'title-master', 'title-veteran', 'title-legend', 'title-premium', 'title-king',
] as const;
export type TitleId = (typeof TITLES)[number];

export const TITLE_INFO: Record<TitleId, { title: string; minLevel: number; price?: number; premium?: boolean }> = {
  none: { title: 'Без титула', minLevel: 1 },
  'title-rookie': { title: 'Новичок', minLevel: 1 },
  'title-strategist': { title: 'Стратег', minLevel: 5 },
  'title-master': { title: 'Мастер карт', minLevel: 15 },
  'title-veteran': { title: 'Ветеран', minLevel: 25 },
  'title-legend': { title: 'Легенда', minLevel: 1, price: 1500 },
  'title-premium': { title: 'Премиум', minLevel: 1, premium: true },
  'title-king': { title: 'Король стола', minLevel: 1, premium: true },
};

/** Quick reactions in a room. The second set needs Premium (checked by the game server). */
export const EMOTES_FREE = ['👍', '😂', '😮', '😢', '😡', '🤝'] as const;
export const EMOTES_PREMIUM = ['🔥', '👑', '💎', '😎', '🤯', '🎉', '🃏', '😈'] as const;
/**
 * Sound reactions: everyone at the table hears a short jingle (synthesised in the app, no audio files).
 * Two are free, the rest come with Premium.
 */
export const SOUND_EMOTES_FREE = ['snd:applause', 'snd:laugh'] as const;
export const SOUND_EMOTES_PREMIUM = ['snd:fanfare', 'snd:drum', 'snd:trombone', 'snd:boom', 'snd:whistle', 'snd:magic'] as const;
export const SOUND_EMOTE_INFO: Record<(typeof SOUND_EMOTES_FREE)[number] | (typeof SOUND_EMOTES_PREMIUM)[number], { icon: string; title: string }> = {
  'snd:applause': { icon: '👏', title: 'Аплодисменты' },
  'snd:laugh': { icon: '🤣', title: 'Смех' },
  'snd:fanfare': { icon: '🎺', title: 'Фанфары' },
  'snd:drum': { icon: '🥁', title: 'Ба-дум-тсс' },
  'snd:trombone': { icon: '🎷', title: 'Грустный тромбон' },
  'snd:boom': { icon: '💥', title: 'Бум' },
  'snd:whistle': { icon: '😗', title: 'Свист' },
  'snd:magic': { icon: '✨', title: 'Магия' },
};
export const EMOTES = [...EMOTES_FREE, ...EMOTES_PREMIUM, ...SOUND_EMOTES_FREE, ...SOUND_EMOTES_PREMIUM] as const;
export type Emote = (typeof EMOTES)[number];
export const EMOTE_GAP_MS = 1500;

export function isEmote(v: unknown): v is Emote {
  return typeof v === 'string' && (EMOTES as readonly string[]).includes(v);
}
export function emoteNeedsPremium(e: Emote): boolean {
  return (EMOTES_PREMIUM as readonly string[]).includes(e) || (SOUND_EMOTES_PREMIUM as readonly string[]).includes(e);
}

export const PREMIUM_PLANS = [
  { id: 'week', days: 7, price: 900 },
  { id: 'month', days: 30, price: 3000 },
] as const;
export type PremiumPlanId = (typeof PREMIUM_PLANS)[number]['id'];

export const DAILY_REWARDS = [50, 60, 70, 80, 100, 120, 250] as const;
export const REFERRAL_REWARD = 100;
export const REFERRAL_WELCOME = 50;
export const GAME_COINS_DAILY_CAP = 300;

/** Achievement tiers, lowest first. Reward is paid in CC when a tier is claimed. */
export const TIERS = [
  { id: 'bronze', title: 'Бронза', color: '#cd7f32', reward: 50 },
  { id: 'silver', title: 'Серебро', color: '#c0c7d0', reward: 100 },
  { id: 'gold', title: 'Золото', color: '#f5c542', reward: 200 },
  { id: 'crown', title: 'Корона', color: '#ff9f1c', reward: 400 },
  { id: 'brilliant', title: 'Бриллиант', color: '#5ee7ff', reward: 800 },
  { id: 'conqueror', title: 'Завоеватель', color: '#ff4d6d', reward: 1500 },
  { id: 'king', title: 'Король', color: '#b388ff', reward: 3000 },
] as const;
export type TierId = (typeof TIERS)[number]['id'];

export function isSoundEmote(e: string): e is keyof typeof SOUND_EMOTE_INFO {
  return e in SOUND_EMOTE_INFO;
}

export function isPremiumActive(premiumUntil: string | null | undefined, now = Date.now()): boolean {
  return !!premiumUntil && Date.parse(premiumUntil) > now;
}

export type CosmeticStatus = 'ok' | 'unknown' | 'locked' | 'not_owned' | 'premium_required';

export interface ShopItem {
  id: string;
  kind: 'card_back' | 'table' | 'avatar_frame' | 'title' | 'card_face' | 'win_effect';
  title: string;
  price: number | null;
  premium: boolean;
  minLevel: number;
  status: CosmeticStatus;
  /** Seasonal item: sold only while its season runs (owned ones stay forever). */
  season?: Season | null;
  seasonActive?: boolean;
  seasonEnds?: string | null;
}

export type Season = 'newyear' | 'navruz';

/** Holiday promo: every Stars pack gives `bonusPct` % more CardCoin until `endsAt`. */
export interface CoinPromo {
  id: string;
  title: string;
  bonusPct: number;
  endsAt: string;
}

export function promoBonus(coins: number, promo: CoinPromo | null | undefined): number {
  const pct = promo && typeof promo.bonusPct === 'number' ? Math.min(100, Math.max(0, promo.bonusPct)) : 0;
  return Math.floor((coins * pct) / 100);
}

export interface ShopResponse {
  coins: number;
  premiumUntil: string | null;
  plans: { id: PremiumPlanId; days: number; price: number }[];
  items: ShopItem[];
  promo?: CoinPromo | null;
}

/** Premium: detailed statistics (server-recorded online games only). */
export interface DetailedStats {
  games: { gameType: string; played: number; wins: number; losses: number; draws: number; rating: number; bestStreak: number; currentStreak: number }[];
  recent: { at: string; gameType: string; result: 'win' | 'loss' | 'draw' | 'abandoned'; rated: boolean; ratingBefore: number | null; ratingAfter: number | null; players: number }[];
  periods: Record<'week' | 'month' | 'all', { played: number; wins: number }>;
  opponents: { firstName: string; photoUrl: string | null; games: number; wins: number }[];
}

export interface WalletResponse {
  coins: number;
  premiumUntil: string | null;
  daily: {
    /** Days in a row including today if claimed; 0 when the streak is broken. */
    streak: number;
    claimedToday: boolean;
    /** Which day of the 7-day cycle the next claim pays (1..7), null if already claimed today. */
    nextDay: number | null;
    multiplier: number;
    rewards: number[];
    totalDays: number;
  };
  referral: {
    code: string;
    invited: number;
    rewarded: number;
    earned: number;
    friends: { firstName: string; photoUrl: string | null; rewarded: boolean; joinedAt: string }[];
  };
  ledger: { delta: number; reason: string; at: string }[];
  /** Present after claiming the daily bonus. */
  reward?: number;
}

export interface AchievementTrack {
  id: string;
  title: string;
  description: string;
  icon: string;
  gameType: string | null;
  thresholds: number[];
  value: number;
  /** Tiers reached (0..7). */
  reached: number;
  /** Tiers already paid out (0..7). */
  claimed: number;
}

export interface ClaimAchievementResponse {
  reward: number;
  coins: number;
  tracks: AchievementTrack[];
}

/** Referral deep link payload: startapp=ref_<code>. */
export const REF_PARAM = /^ref_([0-9a-f]{10})$/i;

/**
 * CardCoin packs sold for Telegram Stars (currency XTR). Keep in sync with public.star_pack() in
 * 0007_payments.sql — the database checks the amount again before crediting.
 */
export const COIN_PACKS = [
  { id: 'cc500', stars: 50, coins: 500, bonus: 0 },
  { id: 'cc1100', stars: 100, coins: 1100, bonus: 10 },
  { id: 'cc3000', stars: 250, coins: 3000, bonus: 20 },
  { id: 'cc6500', stars: 500, coins: 6500, bonus: 30 },
  { id: 'cc14000', stars: 1000, coins: 14000, bonus: 40 },
  { id: 'cc37500', stars: 2500, coins: 37500, bonus: 50 },
] as const;
export type CoinPackId = (typeof COIN_PACKS)[number]['id'];

export function coinPack(id: unknown) {
  return COIN_PACKS.find((p) => p.id === id) ?? null;
}

/** Invoice payload: `cc|<pack>|<userId>[|<promo>]`. Created by the Worker, checked again when Telegram reports the payment. */
export function parseStarPayload(payload: unknown): { pack: (typeof COIN_PACKS)[number]; userId: string; promo: string | null } | null {
  if (typeof payload !== 'string') return null;
  const m = /^cc\|([a-z0-9]{2,16})\|([0-9a-f-]{36})(?:\|([a-z0-9-]{2,32}))?$/.exec(payload);
  const pack = m ? coinPack(m[1]) : null;
  return pack ? { pack, userId: m![2]!, promo: m![3] ?? null } : null;
}
