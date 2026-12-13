import type { GameType } from './games';
import type { UserSettings } from './settings';

export interface PublicUser {
  id: string;
  telegramId: number;
  username: string | null;
  firstName: string;
  lastName: string | null;
  photoUrl: string | null;
  xp: number;
  level: number;
  createdAt: string;
  /** CardCoin balance. */
  coins: number;
  /** ISO time Premium ends, null when not active. */
  premiumUntil: string | null;
  /** Personal referral code (link: startapp=ref_<code>). */
  refCode: string;
}

export interface GameStats {
  gameType: GameType;
  played: number;
  wins: number;
  losses: number;
  draws: number;
  rating: number;
  bestStreak: number;
  currentStreak: number;
}

export interface MeResponse {
  user: PublicUser;
  stats: GameStats[];
  settings: UserSettings;
  /** Cosmetic item ids bought in the shop. */
  owned: string[];
}

export interface AuthResponse extends MeResponse {
  token: string;
  /** Unix seconds. */
  expiresAt: number;
  /** Telegram start_param, if the app was opened via a deep link (e.g. room invite). */
  startParam: string | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  firstName: string;
  username: string | null;
  photoUrl: string | null;
  level: number;
  rating: number;
  wins: number;
  played: number;
}

export interface LeaderboardResponse {
  gameType: GameType;
  period: 'all' | 'weekly';
  entries: LeaderboardEntry[];
  me: LeaderboardEntry | null;
}

export interface ApiError {
  error: string;
  code: 'bad_request' | 'unauthorized' | 'forbidden' | 'not_found' | 'rate_limited' | 'internal';
}
