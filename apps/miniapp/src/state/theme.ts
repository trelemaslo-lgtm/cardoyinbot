import { useEffect, useState } from 'react';
import type { ThemePref } from '@card-arena/shared-types';
import { onTelegramThemeChange, setChromeColors, telegramColorScheme } from '../lib/telegram';

const CHROME = { dark: '#07070a', light: '#f4f7fc' } as const;

/** Resolves the user's theme preference against Telegram's colour scheme and applies it to <html>. */
export function useApplyTheme(pref: ThemePref) {
  const [scheme, setScheme] = useState<'dark' | 'light'>(() => (pref === 'system' ? telegramColorScheme() : pref));

  useEffect(() => {
    const resolve = () => setScheme(pref === 'system' ? telegramColorScheme() : pref);
    resolve();
    return onTelegramThemeChange(resolve);
  }, [pref]);

  useEffect(() => {
    document.documentElement.dataset.theme = scheme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', CHROME[scheme]);
    setChromeColors(CHROME[scheme]);
  }, [scheme]);

  return scheme;
}
