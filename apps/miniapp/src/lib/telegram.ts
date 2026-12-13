/**
 * Thin typed wrapper around the official Telegram WebApp SDK (window.Telegram.WebApp).
 * Every call is feature-detected so the app also renders in a normal browser during development
 * and degrades gracefully on older Telegram clients.
 */

type HapticImpact = 'light' | 'medium' | 'heavy' | 'rigid' | 'soft';
type HapticNotify = 'error' | 'success' | 'warning';

interface SafeArea { top: number; bottom: number; left: number; right: number }

interface TgWebApp {
  initData: string;
  initDataUnsafe: { start_param?: string };
  version: string;
  platform: string;
  colorScheme: 'light' | 'dark';
  themeParams: Record<string, string | undefined>;
  isExpanded: boolean;
  viewportStableHeight: number;
  safeAreaInset?: SafeArea;
  contentSafeAreaInset?: SafeArea;
  ready(): void;
  expand(): void;
  isVersionAtLeast(v: string): boolean;
  setHeaderColor(c: string): void;
  setBackgroundColor(c: string): void;
  setBottomBarColor?(c: string): void;
  disableVerticalSwipes?(): void;
  enableClosingConfirmation?(): void;
  openTelegramLink(url: string): void;
  openLink(url: string): void;
  openInvoice?(url: string, cb?: (status: 'paid' | 'cancelled' | 'failed' | 'pending') => void): void;
  onEvent(e: string, cb: () => void): void;
  offEvent(e: string, cb: () => void): void;
  BackButton: { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void };
  HapticFeedback?: {
    impactOccurred(s: HapticImpact): void;
    notificationOccurred(t: HapticNotify): void;
    selectionChanged(): void;
  };
}

declare global {
  interface Window { Telegram?: { WebApp?: TgWebApp } }
}

export const tg: TgWebApp | undefined = typeof window !== 'undefined' ? window.Telegram?.WebApp : undefined;

/** True only when running inside a Telegram client (initData is present). */
export const insideTelegram = Boolean(tg?.initData);

const atLeast = (v: string) => Boolean(tg?.isVersionAtLeast?.(v));

/**
 * The signed initData string to send to the backend.
 * NOTE: initDataUnsafe is never used for authentication — the server verifies this string's HMAC.
 */
export function getInitData(): string | null {
  if (tg?.initData) return tg.initData;
  if (import.meta.env.DEV && import.meta.env.VITE_DEV_INIT_DATA) return import.meta.env.VITE_DEV_INIT_DATA as string;
  return null;
}

export function initTelegram() {
  if (!tg) return;
  tg.ready();
  tg.expand();
  if (atLeast('7.7')) tg.disableVerticalSwipes?.();
  applySafeArea();
  tg.onEvent('safeAreaChanged', applySafeArea);
  tg.onEvent('contentSafeAreaChanged', applySafeArea);
}

function applySafeArea() {
  const root = document.documentElement.style;
  const sa = tg?.safeAreaInset;
  const csa = tg?.contentSafeAreaInset;
  // Telegram's own insets (fullscreen mode, Bot API 8.0+) are added on top of CSS env() insets.
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  root.setProperty('--tg-safe-top', `${n(sa?.top) + n(csa?.top)}px`);
  root.setProperty('--tg-safe-bottom', `${n(sa?.bottom) + n(csa?.bottom)}px`);
}

export function setChromeColors(bg: string) {
  if (!tg) return;
  try {
    if (atLeast('6.1')) {
      tg.setHeaderColor(bg);
      tg.setBackgroundColor(bg);
    }
    if (atLeast('7.10')) tg.setBottomBarColor?.(bg);
  } catch {
    /* older clients reject custom colours */
  }
}

let hapticsEnabled = true;
export function setHapticsEnabled(v: boolean) { hapticsEnabled = v; }

export const haptic = {
  tap() { if (hapticsEnabled && atLeast('6.1')) tg?.HapticFeedback?.selectionChanged(); },
  impact(s: HapticImpact = 'light') { if (hapticsEnabled && atLeast('6.1')) tg?.HapticFeedback?.impactOccurred(s); },
  notify(t: HapticNotify) { if (hapticsEnabled && atLeast('6.1')) tg?.HapticFeedback?.notificationOccurred(t); },
};

export function telegramColorScheme(): 'light' | 'dark' {
  if (tg?.colorScheme) return tg.colorScheme;
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export function onTelegramThemeChange(cb: () => void): () => void {
  if (tg) {
    tg.onEvent('themeChanged', cb);
    return () => tg.offEvent('themeChanged', cb);
  }
  const mq = window.matchMedia?.('(prefers-color-scheme: light)');
  mq?.addEventListener('change', cb);
  return () => mq?.removeEventListener('change', cb);
}

export function bindBackButton(visible: boolean, onBack: () => void): () => void {
  if (!tg || !atLeast('6.1')) return () => {};
  if (visible) {
    tg.BackButton.show();
    tg.BackButton.onClick(onBack);
  } else {
    tg.BackButton.hide();
  }
  return () => tg.BackButton.offClick(onBack);
}

/** Opens a t.me link inside Telegram, or a new tab in a browser. */
export function openTelegramLink(url: string) {
  if (tg && url.startsWith('https://t.me/')) tg.openTelegramLink(url);
  else window.open(url, '_blank', 'noopener');
}

const BOT = (import.meta.env.VITE_BOT_USERNAME as string | undefined) ?? 'cardoyinbot';
const APP = (import.meta.env.VITE_MINIAPP_SHORT_NAME as string | undefined) ?? 'play';

export function miniAppLink(startParam?: string) {
  const base = `https://t.me/${BOT}/${APP}`;
  return startParam ? `${base}?startapp=${encodeURIComponent(startParam)}` : base;
}

export function shareInvite(startParam: string, text: string) {
  const url = `https://t.me/share/url?url=${encodeURIComponent(miniAppLink(startParam))}&text=${encodeURIComponent(text)}`;
  openTelegramLink(url);
}

export const botLink = `https://t.me/${BOT}`;

/**
 * Opens Telegram's own payment sheet for a Stars invoice. Resolves with the status Telegram reports;
 * the coins themselves arrive only after the server gets the payment from Telegram.
 */
export function openInvoice(url: string): Promise<'paid' | 'cancelled' | 'failed' | 'pending'> {
  return new Promise((resolve) => {
    if (tg?.openInvoice && atLeast('6.1')) tg.openInvoice(url, resolve);
    else {
      openTelegramLink(url);
      resolve('pending');
    }
  });
}

/** start_param can also arrive as a plain query param when the app is opened from the bot's web_app button. */
export function readStartParamFromUrl(): string | null {
  const p = new URLSearchParams(window.location.search).get('startapp');
  return p && /^[A-Za-z0-9_-]{1,64}$/.test(p) ? p : null;
}
