import { describe, expect, it } from 'vitest';
import { levelForXp, xpForLevel, levelProgress, leagueForRating, parseSettingsPatch } from '@card-arena/shared-types';

describe('progression', () => {
  it('level curve is consistent with xpForLevel (and SQL level_for_xp)', () => {
    for (let l = 1; l < 100; l++) {
      expect(levelForXp(xpForLevel(l))).toBe(l);
      if (l > 1) expect(levelForXp(xpForLevel(l) - 1)).toBe(l - 1);
    }
    expect(levelForXp(-5)).toBe(1);
    expect(levelForXp(Number.NaN)).toBe(1);
    expect(levelForXp(1e12)).toBe(100);
  });

  it('progress ratio', () => {
    expect(levelProgress(150)).toMatchObject({ level: 2, current: 50, needed: 200 });
  });

  it('leagues', () => {
    expect(leagueForRating(1000).id).toBe('bronze');
    expect(leagueForRating(1300).id).toBe('gold');
    expect(leagueForRating(2500).id).toBe('master');
  });
});

describe('parseSettingsPatch', () => {
  it('accepts valid partial patches', () => {
    expect(parseSettingsPatch({ theme: 'dark', haptics: false })).toEqual({ ok: true, value: { theme: 'dark', haptics: false } });
  });
  it('rejects unknown keys, bad types and empty patches', () => {
    expect(parseSettingsPatch({ theme: 'neon' }).ok).toBe(false);
    expect(parseSettingsPatch({ sound: 'yes' }).ok).toBe(false);
    expect(parseSettingsPatch({ xp: 9999 }).ok).toBe(false);
    expect(parseSettingsPatch({}).ok).toBe(false);
    expect(parseSettingsPatch(null).ok).toBe(false);
    expect(parseSettingsPatch([]).ok).toBe(false);
  });
});
