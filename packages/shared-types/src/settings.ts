export const THEME_PREFS = ['system', 'dark', 'light'] as const;
export type ThemePref = (typeof THEME_PREFS)[number];

export const LANGUAGES = ['ru', 'en', 'uk'] as const;
export type Language = (typeof LANGUAGES)[number];

import { AVATAR_FRAMES, TITLES, type AvatarFrame, type TitleId } from './economy';

export const CARD_SKINS = [
  'classic', 'emerald', 'arctic-blue', 'sunset', 'royal-gold', 'samarkand', 'sakura', 'midnight', 'neon', 'obsidian',
  'dragon', 'galaxy', 'pharaoh', 'aurora', 'diamond', 'king', 'newyear', 'navruz',
] as const;
export type CardSkin = (typeof CARD_SKINS)[number];

/**
 * How a cosmetic is unlocked. Display copy of cosmetic_items (the DB is authoritative and enforces it):
 * by level, bought once for CardCoin (`price`), or usable while Premium is active (`premium`).
 */
export interface CosmeticInfo {
  title: string;
  minLevel: number;
  price?: number;
  premium?: boolean;
  /** Seasonal: sold only during New Year (1 Dec – 15 Jan) or Navro'z (1 Mar – 5 Apr). */
  season?: 'newyear' | 'navruz';
}

export const CARD_SKIN_INFO: Record<CardSkin, CosmeticInfo> = {
  classic: { title: 'Классика', minLevel: 1 },
  emerald: { title: 'Изумруд', minLevel: 2 },
  'arctic-blue': { title: 'Арктика', minLevel: 3 },
  sunset: { title: 'Закат', minLevel: 4 },
  'royal-gold': { title: 'Королевское золото', minLevel: 5 },
  samarkand: { title: 'Самарканд', minLevel: 6 },
  sakura: { title: 'Сакура', minLevel: 8 },
  midnight: { title: 'Полночь', minLevel: 10 },
  neon: { title: 'Неон', minLevel: 12 },
  obsidian: { title: 'Обсидиан', minLevel: 15 },
  dragon: { title: 'Дракон', minLevel: 1, price: 600 },
  galaxy: { title: 'Галактика', minLevel: 1, price: 900 },
  pharaoh: { title: 'Фараон', minLevel: 1, price: 1200 },
  aurora: { title: 'Северное сияние', minLevel: 1, premium: true },
  diamond: { title: 'Бриллиант', minLevel: 1, premium: true },
  king: { title: 'Королевская', minLevel: 1, premium: true },
  newyear: { title: 'Новогодняя', minLevel: 1, price: 1000, season: 'newyear' },
  navruz: { title: 'Навруз', minLevel: 1, price: 1000, season: 'navruz' },
};

/** Table cloth under the cards (cosmetic_items of kind 'table'). */
export const TABLE_SKINS = ['green', 'navy', 'burgundy', 'purple', 'teal', 'walnut', 'onyx', 'ruby', 'ocean', 'velvet-gold', 'cosmos', 'winter', 'spring'] as const;
export type TableSkin = (typeof TABLE_SKINS)[number];

export const TABLE_SKIN_INFO: Record<TableSkin, CosmeticInfo & { color: string }> = {
  green: { title: 'Зелёное сукно', minLevel: 1, color: '#14543d' },
  navy: { title: 'Ночной синий', minLevel: 2, color: '#16306b' },
  burgundy: { title: 'Бордо', minLevel: 4, color: '#5e1424' },
  purple: { title: 'Аметист', minLevel: 6, color: '#3e1a6b' },
  teal: { title: 'Лазурь', minLevel: 8, color: '#0d5560' },
  walnut: { title: 'Орех', minLevel: 10, color: '#5a3a1c' },
  onyx: { title: 'Оникс', minLevel: 14, color: '#1b1b20' },
  ruby: { title: 'Рубин', minLevel: 1, price: 500, color: '#8a0f2e' },
  ocean: { title: 'Океан', minLevel: 1, price: 800, color: '#0a5a8c' },
  'velvet-gold': { title: 'Золотой бархат', minLevel: 1, premium: true, color: '#6b4c0c' },
  cosmos: { title: 'Космос', minLevel: 1, premium: true, color: '#2a1260' },
  winter: { title: 'Зимняя сказка', minLevel: 1, price: 800, season: 'newyear', color: '#1d4f86' },
  spring: { title: 'Весенний сад', minLevel: 1, price: 800, season: 'navruz', color: '#2f7a3a' },
};

/** Card face design (what YOU see on the cards' fronts). */
export const CARD_FACES = ['face-classic', 'face-newyear', 'face-navruz', 'face-royal'] as const;
export type CardFace = (typeof CARD_FACES)[number];
export const CARD_FACE_INFO: Record<CardFace, CosmeticInfo> = {
  'face-classic': { title: 'Классика', minLevel: 1 },
  'face-newyear': { title: 'Новогодние', minLevel: 1, price: 1500, season: 'newyear' },
  'face-navruz': { title: 'Навруз', minLevel: 1, price: 1500, season: 'navruz' },
  'face-royal': { title: 'Королевские', minLevel: 1, premium: true },
};

/** Victory animation: plays on your win (and other players see it in online games). */
export const WIN_EFFECTS = ['win-confetti', 'win-fireworks', 'win-gold', 'win-snow', 'win-tulips', 'win-cards', 'win-crown'] as const;
export type WinEffect = (typeof WIN_EFFECTS)[number];
export const WIN_EFFECT_INFO: Record<WinEffect, CosmeticInfo & { icon: string }> = {
  'win-confetti': { title: 'Конфетти', minLevel: 1, icon: '🎊' },
  'win-fireworks': { title: 'Салют', minLevel: 1, price: 900, icon: '🎆' },
  'win-gold': { title: 'Золотой дождь', minLevel: 1, price: 1400, icon: '🪙' },
  'win-snow': { title: 'Снегопад', minLevel: 1, price: 700, season: 'newyear', icon: '❄️' },
  'win-tulips': { title: 'Тюльпаны', minLevel: 1, price: 700, season: 'navruz', icon: '🌷' },
  'win-cards': { title: 'Карточный вихрь', minLevel: 1, premium: true, icon: '🃏' },
  'win-crown': { title: 'Корона чемпиона', minLevel: 1, premium: true, icon: '👑' },
};

export interface UserSettings {
  theme: ThemePref;
  language: Language;
  sound: boolean;
  haptics: boolean;
  notifications: boolean;
  cardSkin: CardSkin;
  tableSkin: TableSkin;
  /** Avatar frame id, or 'none'. */
  avatarFrame: AvatarFrame;
  /** Title (shown under the name), or 'none'. */
  title: TitleId;
  cardFace: CardFace;
  winEffect: WinEffect;
  /** Show cards with 4-colour suits for readability. */
  fourColorSuits: boolean;
}

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'system',
  language: 'ru',
  sound: true,
  haptics: true,
  notifications: true,
  cardSkin: 'classic',
  tableSkin: 'green',
  avatarFrame: 'none',
  title: 'none',
  cardFace: 'face-classic',
  winEffect: 'win-confetti',
  fourColorSuits: false,
};

export type SettingsPatch = Partial<UserSettings>;

const BOOL_KEYS = ['sound', 'haptics', 'notifications', 'fourColorSuits'] as const;

/**
 * Strict validation of an untrusted settings patch. Unknown keys are rejected,
 * not ignored, so typos and probing show up as errors.
 */
export function parseSettingsPatch(input: unknown): { ok: true; value: SettingsPatch } | { ok: false; error: string } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { ok: false, error: 'body must be an object' };
  }
  const out: SettingsPatch = {};
  for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
    switch (key) {
      case 'theme':
        if (!THEME_PREFS.includes(val as ThemePref)) return { ok: false, error: 'invalid theme' };
        out.theme = val as ThemePref;
        break;
      case 'language':
        if (!LANGUAGES.includes(val as Language)) return { ok: false, error: 'invalid language' };
        out.language = val as Language;
        break;
      case 'cardSkin':
        if (!CARD_SKINS.includes(val as CardSkin)) return { ok: false, error: 'invalid cardSkin' };
        out.cardSkin = val as CardSkin;
        break;
      case 'tableSkin':
        if (!TABLE_SKINS.includes(val as TableSkin)) return { ok: false, error: 'invalid tableSkin' };
        out.tableSkin = val as TableSkin;
        break;
      case 'avatarFrame':
        if (!AVATAR_FRAMES.includes(val as AvatarFrame)) return { ok: false, error: 'invalid avatarFrame' };
        out.avatarFrame = val as AvatarFrame;
        break;
      case 'title':
        if (!TITLES.includes(val as TitleId)) return { ok: false, error: 'invalid title' };
        out.title = val as TitleId;
        break;
      case 'cardFace':
        if (!CARD_FACES.includes(val as CardFace)) return { ok: false, error: 'invalid cardFace' };
        out.cardFace = val as CardFace;
        break;
      case 'winEffect':
        if (!WIN_EFFECTS.includes(val as WinEffect)) return { ok: false, error: 'invalid winEffect' };
        out.winEffect = val as WinEffect;
        break;
      default:
        if ((BOOL_KEYS as readonly string[]).includes(key)) {
          if (typeof val !== 'boolean') return { ok: false, error: `${key} must be boolean` };
          out[key as (typeof BOOL_KEYS)[number]] = val;
          break;
        }
        return { ok: false, error: `unknown key: ${key}` };
    }
  }
  if (Object.keys(out).length === 0) return { ok: false, error: 'empty patch' };
  return { ok: true, value: out };
}
