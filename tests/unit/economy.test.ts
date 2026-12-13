import { describe, expect, it } from 'vitest';
import {
  AVATAR_FRAMES, CARD_SKIN_INFO, CARD_SKINS, DAILY_REWARDS, EMOTES, EMOTES_FREE, emoteNeedsPremium, isEmote, isPremiumActive,
  parseSettingsPatch, PREMIUM_PLANS, REF_PARAM, TABLE_SKIN_INFO, TABLE_SKINS, TIERS, TITLE_INFO, TITLES,
} from '@card-arena/shared-types';
import { issueTicket, verifyTicket } from '../../workers/api/src/tickets';

describe('economy catalogue', () => {
  it('has seven achievement tiers from Bronze to King with growing rewards', () => {
    expect(TIERS.map((t) => t.id)).toEqual(['bronze', 'silver', 'gold', 'crown', 'brilliant', 'conqueror', 'king']);
    for (let i = 1; i < TIERS.length; i++) expect(TIERS[i]!.reward).toBeGreaterThan(TIERS[i - 1]!.reward);
  });

  it('matches the SQL prices and rewards', () => {
    expect(DAILY_REWARDS).toEqual([50, 60, 70, 80, 100, 120, 250]);
    expect(PREMIUM_PLANS).toEqual([{ id: 'week', days: 7, price: 900 }, { id: 'month', days: 30, price: 3000 }]);
    expect(TIERS.map((t) => t.reward)).toEqual([50, 100, 200, 400, 800, 1500, 3000]);
    expect(CARD_SKIN_INFO.dragon.price).toBe(600);
    expect(TABLE_SKIN_INFO.cosmos.premium).toBe(true);
  });

  it('every cosmetic is either level-locked, sold or premium — never both sold and premium', () => {
    const all = [
      ...CARD_SKINS.map((k) => CARD_SKIN_INFO[k]),
      ...TABLE_SKINS.map((k) => TABLE_SKIN_INFO[k]),
      ...TITLES.map((k) => TITLE_INFO[k]),
    ];
    for (const i of all) expect(Boolean(i.price && i.premium)).toBe(false);
  });

  it('separates free and premium emotes', () => {
    expect(isEmote('👍')).toBe(true);
    expect(isEmote('<script>')).toBe(false);
    expect(emoteNeedsPremium('👍')).toBe(false);
    expect(emoteNeedsPremium('👑')).toBe(true);
    expect(new Set(EMOTES).size).toBe(EMOTES.length);
    expect(EMOTES_FREE.length).toBeGreaterThan(0);
  });

  it('checks premium expiry', () => {
    expect(isPremiumActive(null)).toBe(false);
    expect(isPremiumActive(new Date(Date.now() + 60_000).toISOString())).toBe(true);
    expect(isPremiumActive(new Date(Date.now() - 60_000).toISOString())).toBe(false);
  });

  it('parses referral start params strictly', () => {
    expect(REF_PARAM.exec('ref_0123456789')?.[1]).toBe('0123456789');
    expect(REF_PARAM.exec('ref_xyz')).toBeNull();
    expect(REF_PARAM.exec('room_ABCDEF')).toBeNull();
  });

  it('accepts only known frames and titles in a settings patch', () => {
    expect(parseSettingsPatch({ avatarFrame: 'frame-gold', title: 'title-king' })).toEqual({ ok: true, value: { avatarFrame: 'frame-gold', title: 'title-king' } });
    expect(parseSettingsPatch({ avatarFrame: 'frame-hacker' }).ok).toBe(false);
    expect(parseSettingsPatch({ title: 'Админ' }).ok).toBe(false);
    expect(parseSettingsPatch({ cardSkin: 'king' }).ok).toBe(true);
    expect(AVATAR_FRAMES).toContain('none');
  });
});

describe('room ticket', () => {
  it('carries premium, frame and title signed by the server', async () => {
    const t = await issueTicket({ sub: 'u1', room: 'ABCDEF', name: 'A', photo: null, level: 3, rating: 1000, premium: true, frame: 'frame-gold', title: 'title-king' }, 'x'.repeat(32));
    const v = await verifyTicket(t, 'x'.repeat(32));
    expect(v).toMatchObject({ premium: true, frame: 'frame-gold', title: 'title-king' });
    await expect(verifyTicket(t.slice(0, -2) + 'AA', 'x'.repeat(32))).rejects.toThrow();
  });
});
