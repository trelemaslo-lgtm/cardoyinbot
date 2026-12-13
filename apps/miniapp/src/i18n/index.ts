import { UZ } from './uz';

/**
 * Interface language. Russian strings are the source and the dictionary key; other languages map them.
 * The choice is a display preference only, kept on the device (localStorage).
 */
export type Lang = 'ru' | 'uz';
export const LANGS: { id: Lang; title: string }[] = [
  { id: 'ru', title: 'Русский' },
  { id: 'uz', title: "O'zbekcha" },
];

const KEY = 'ca:lang';

function detect(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'ru' || saved === 'uz') return saved;
  } catch {
    /* storage blocked */
  }
  // Display preference only (never used for auth): Telegram's interface language.
  const code = (window as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { language_code?: string } } } } }).Telegram?.WebApp
    ?.initDataUnsafe?.user?.language_code;
  if (code?.startsWith('uz')) return 'uz';
  const nav = typeof navigator !== 'undefined' ? navigator.language : '';
  return nav.startsWith('uz') ? 'uz' : 'ru';
}

let current: Lang = typeof window !== 'undefined' ? detect() : 'ru';
if (typeof document !== 'undefined') document.documentElement.lang = current;

export const getLang = () => current;
const UZ_MONTHS = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];
const pad = (n: number) => String(n).padStart(2, '0');

/** Short date in the interface language: "13 дек." / "13-dek"; parts: day, year, time. */
export function fmtDate(iso: string, parts: { day?: boolean; year?: boolean; time?: boolean }): string {
  const d = new Date(iso);
  if (current !== 'uz') {
    const o: Intl.DateTimeFormatOptions = { month: 'short' };
    if (parts.day) o.day = 'numeric';
    if (parts.year) o.year = 'numeric';
    if (parts.time) Object.assign(o, { hour: '2-digit', minute: '2-digit' });
    return parts.time ? d.toLocaleString('ru-RU', o) : d.toLocaleDateString('ru-RU', o);
  }
  let out = parts.day ? `${d.getDate()}-${UZ_MONTHS[d.getMonth()]}` : UZ_MONTHS[d.getMonth()]!;
  if (parts.year) out += ` ${d.getFullYear()}`;
  if (parts.time) out += `, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return out;
}

/** Switch language. Reloads so that every screen (and module-level labels) is rebuilt in the new language. */
export function setLang(lang: Lang) {
  if (lang === current) return;
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* ignore */
  }
  window.location.reload();
}

/** Translate a Russian source string; `{name}` placeholders are filled from `vars`. */
export function tr(ru: string, vars?: Record<string | number, string | number | null | undefined>): string {
  let out = current === 'uz' ? (UZ[ru] ?? ru) : ru;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] === undefined || vars[k] === null ? m : String(vars[k])));
  return out;
}

/** Russian plural form helper: plural(n, 'игрок', 'игрока', 'игроков'). Uzbek has no plural agreement after numbers. */
export function plural(n: number, one: string, few: string, many: string): string {
  if (current === 'uz') return tr(one);
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
