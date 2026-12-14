import type {
  AchievementTrack, DetailedStats, ClaimAchievementResponse, CoinPackId, PremiumPlanId, ShopResponse, WalletResponse,
  ApiError, AuthResponse, CreateRoomRequest, FriendsResponse, GameType, HistoryEntry, JoinResponse, LeaderboardResponse, MeResponse, ProgressResponse, RoomInfo, SettingsPatch,
} from '@card-arena/shared-types';
import { tr } from '../i18n';

const BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '');

export class ApiRequestError extends Error {
  constructor(message: string, readonly status: number, readonly code: ApiError['code'] | 'network') {
    super(message);
  }
}

let token: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setSessionToken(t: string | null) { token = t; }
export function setUnauthorizedHandler(fn: () => void) { onUnauthorized = fn; }

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 10_000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { ...init, headers, signal: controller.signal });
  } catch {
    throw new ApiRequestError(tr('Нет соединения с сервером'), 0, 'network');
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiError | null;
    if (res.status === 401 && token) onUnauthorized?.();
    throw new ApiRequestError(body?.error ?? `HTTP ${res.status}`, res.status, body?.code ?? 'internal');
  }
  return (await res.json()) as T;
}

export const api = {
  login: (initData: string) => request<AuthResponse>('/v1/auth/telegram', { method: 'POST', body: JSON.stringify({ initData }) }),
  me: () => request<MeResponse>('/v1/me'),
  updateSettings: (patch: SettingsPatch) => request<MeResponse>('/v1/me/settings', { method: 'PATCH', body: JSON.stringify(patch) }),
  leaderboard: (game: GameType, period: 'all' | 'weekly') =>
    request<LeaderboardResponse>(`/v1/leaderboard?game=${game}&period=${period}`),

  createRoom: (body: CreateRoomRequest) => request<{ code: string }>('/v1/rooms', { method: 'POST', body: JSON.stringify(body) }),
  quickMatch: (body: CreateRoomRequest) => request<{ code: string }>('/v1/match', { method: 'POST', body: JSON.stringify(body) }),
  room: (code: string) => request<RoomInfo>(`/v1/rooms/${encodeURIComponent(code)}`),
  joinRoom: (code: string) => request<JoinResponse>(`/v1/rooms/${encodeURIComponent(code)}/join`, { method: 'POST', body: '{}' }),
  inviteFriend: (code: string, friendId: string) =>
    request<{ sent: boolean }>(`/v1/rooms/${encodeURIComponent(code)}/invite`, { method: 'POST', body: JSON.stringify({ friendId }) }),

  friends: () => request<FriendsResponse>('/v1/friends'),
  addFriend: (username: string) => request<FriendsResponse>('/v1/friends', { method: 'POST', body: JSON.stringify({ username }) }),
  respondFriend: (id: string, accept: boolean) => request<FriendsResponse>(`/v1/friends/${id}/${accept ? 'accept' : 'decline'}`, { method: 'POST', body: '{}' }),
  removeFriend: (id: string) => request<FriendsResponse>(`/v1/friends/${id}`, { method: 'DELETE' }),

  history: () => request<HistoryEntry[]>('/v1/me/history'),
  progress: () => request<ProgressResponse>('/v1/me/progress'),
  wallet: () => request<WalletResponse>('/v1/me/wallet'),
  enterReferral: (code: string) => request<WalletResponse>('/v1/me/referral', { method: 'POST', body: JSON.stringify({ code }) }),
  detailedStats: () => request<DetailedStats>('/v1/me/stats'),
  claimDaily: () => request<WalletResponse>('/v1/me/daily', { method: 'POST', body: '{}' }),
  achievements: () => request<AchievementTrack[]>('/v1/me/achievements'),
  claimAchievement: (id: string) =>
    request<ClaimAchievementResponse>(`/v1/me/achievements/${encodeURIComponent(id)}/claim`, { method: 'POST', body: '{}' }),
  shop: () => request<ShopResponse>('/v1/shop'),
  buyItem: (itemId: string) => request<ShopResponse>('/v1/shop/buy', { method: 'POST', body: JSON.stringify({ itemId }) }),
  coinInvoice: (pack: CoinPackId) => request<{ url: string }>('/v1/shop/coins', { method: 'POST', body: JSON.stringify({ pack }) }),
  buyPremium: (plan: PremiumPlanId) => request<ShopResponse>('/v1/shop/premium', { method: 'POST', body: JSON.stringify({ plan }) }),
  claimMission: (id: string) => request<ProgressResponse>(`/v1/me/missions/${encodeURIComponent(id)}/claim`, { method: 'POST', body: '{}' }),
};

/** Business-rule errors raised by the database, in words for people. */
const RULE_TEXT: Record<string, string> = {
  not_enough_coins: 'Не хватает CardCoin',
  already_owned: 'Уже куплено',
  not_for_sale: 'Этот предмет не продаётся',
  premium_required: 'Нужен Премиум',
  not_owned: 'Сначала купите в магазине',
  skin_locked: 'Это оформление ещё не открыто',
  daily_claimed: 'Бонус за сегодня уже получен',
  'payments unavailable': 'Оплата сейчас недоступна, попробуйте позже',
  nothing_to_claim: 'Награда уже получена',
  unknown_skin: 'Сервер не обновлён: в Supabase нужно выполнить 0009_seasons.sql',
  season_over: 'Сезон закончился — этот предмет больше не продаётся',
  already_referred: 'Вы уже приглашены другом',
  bad_code: 'Код не найден',
  own_code: 'Это ваш собственный код',
  referral_too_late: 'Код можно ввести только в первые 7 дней и до первой онлайн-партии',
  'invalid code': 'Код — 10 символов (буквы a–f и цифры)',
};

/** A message for people, in place of the API's technical error text. */
export function errorText(e: unknown, fallback = tr('Что-то пошло не так')): string {
  if (!(e instanceof ApiRequestError)) return fallback;
  if (e.code === 'network') return tr('Нет соединения с сервером');
  if (/migration missing/.test(e.message)) {
    const file = /\d{4}_\w+\.sql/.exec(e.message)?.[0] ?? '0006_economy.sql';
    return tr('Сервер не обновлён: в Supabase нужно выполнить {0}', { 0: file });
  }
  const rule = RULE_TEXT[e.message];
  if (rule) return tr(rule);
  if (/game server not configured/.test(e.message)) return tr('Игровой сервер не настроен: выполните wrangler deploy');
  if (e.status === 401) return tr('Сессия истекла — перезапустите приложение');
  if (e.status === 429) return tr('Слишком много запросов, подождите немного');
  if (e.status >= 500) return tr('Ошибка сервера ({0}): {1}', { 0: e.status, 1: e.message });
  return e.message || fallback;
}
