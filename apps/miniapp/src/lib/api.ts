import type { ApiError, AuthResponse, GameType, LeaderboardResponse, MeResponse, SettingsPatch } from '@card-arena/shared-types';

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
    throw new ApiRequestError('Нет соединения с сервером', 0, 'network');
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
};
