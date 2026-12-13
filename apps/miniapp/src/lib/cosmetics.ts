import {
  AVATAR_FRAME_INFO, CARD_SKIN_INFO, isPremiumActive, TABLE_SKIN_INFO, TITLE_INFO,
  type AvatarFrame, type CardSkin, type CosmeticStatus, type MeResponse, type TableSkin, type TitleId, type UserSettings,
} from '@card-arena/shared-types';

export type ItemKind = 'card_back' | 'table' | 'avatar_frame' | 'title';

export interface ItemInfo {
  title: string;
  minLevel: number;
  price?: number;
  premium?: boolean;
}

export function itemInfo(kind: ItemKind, id: string): ItemInfo | null {
  const table: Record<string, ItemInfo> =
    kind === 'card_back' ? CARD_SKIN_INFO : kind === 'table' ? TABLE_SKIN_INFO : kind === 'title' ? TITLE_INFO : (AVATAR_FRAME_INFO as Record<string, Omit<ItemInfo, 'minLevel'> & { minLevel?: number }> as Record<string, ItemInfo>);
  const i = table[id];
  return i ? { ...i, minLevel: i.minLevel ?? 1 } : null;
}

/** Same rule as the database (cosmetic_status); the server still decides. */
export function itemStatus(me: MeResponse, kind: ItemKind, id: string): CosmeticStatus {
  if (id === 'none') return 'ok';
  const i = itemInfo(kind, id);
  if (!i) return 'unknown';
  if (i.premium) return isPremiumActive(me.user.premiumUntil) ? 'ok' : 'premium_required';
  if (i.price) return (me.owned ?? []).includes(id) ? 'ok' : 'not_owned';
  return me.user.level >= i.minLevel ? 'ok' : 'locked';
}

/**
 * The settings actually shown: a premium card back, table, frame or title falls back to the default
 * once Premium has ended (the choice is kept and comes back when Premium is renewed).
 */
export function effectiveSettings(me: MeResponse): UserSettings {
  const s = me.settings;
  const ok = (kind: ItemKind, id: string | undefined) => !!id && itemStatus(me, kind, id) === 'ok';
  return {
    ...s,
    cardSkin: ok('card_back', s.cardSkin) ? s.cardSkin : ('classic' as CardSkin),
    tableSkin: ok('table', s.tableSkin) ? s.tableSkin : ('green' as TableSkin),
    avatarFrame: ok('avatar_frame', s.avatarFrame) ? s.avatarFrame : ('none' as AvatarFrame),
    title: ok('title', s.title) ? s.title : ('none' as TitleId),
  };
}

export const premiumOf = (me: MeResponse) => isPremiumActive(me.user.premiumUntil);
