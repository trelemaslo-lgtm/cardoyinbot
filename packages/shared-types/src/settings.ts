export const THEME_PREFS = ['system', 'dark', 'light'] as const;
export type ThemePref = (typeof THEME_PREFS)[number];

export const LANGUAGES = ['ru', 'en', 'uk'] as const;
export type Language = (typeof LANGUAGES)[number];

export const CARD_SKINS = ['classic', 'arctic-blue', 'royal-gold'] as const;
export type CardSkin = (typeof CARD_SKINS)[number];

/** Display copy of cosmetic_items.unlock_rule (the DB is authoritative and enforces it). */
export const CARD_SKIN_INFO: Record<CardSkin, { title: string; minLevel: number }> = {
  classic: { title: 'Классика', minLevel: 1 },
  'arctic-blue': { title: 'Арктика', minLevel: 3 },
  'royal-gold': { title: 'Королевское золото', minLevel: 5 },
};

export interface UserSettings {
  theme: ThemePref;
  language: Language;
  sound: boolean;
  haptics: boolean;
  notifications: boolean;
  cardSkin: CardSkin;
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
