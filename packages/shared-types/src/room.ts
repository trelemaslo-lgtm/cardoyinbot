import type { GameType } from './games';

/** Wire protocol between the Mini App and the room Durable Object (JSON over WebSocket). */

export type RoomVisibility = 'private' | 'matchmaking';
export type RoomStatus = 'lobby' | 'playing' | 'finished';

export interface RoomSeat {
  seat: number;
  kind: 'empty' | 'human' | 'bot';
  userId: string | null;
  name: string;
  photoUrl: string | null;
  level: number | null;
  rating: number | null;
  connected: boolean;
  /** The player left or kept timing out: the server plays for them. */
  auto: boolean;
}

export interface RoomInfo {
  code: string;
  game: GameType;
  variant: string;
  rules: Record<string, unknown>;
  maxPlayers: number;
  turnSeconds: number;
  visibility: RoomVisibility;
  hostId: string | null;
  status: RoomStatus;
  seats: RoomSeat[];
  createdAt: number;
  /** Rated = only humans at the table. */
  rated: boolean;
  matchNo: number;
}

export interface PlayerResult {
  seat: number;
  name: string;
  isBot: boolean;
  result: 'win' | 'loss' | 'draw' | 'abandoned';
  place: number;
  score: number | null;
  team: 0 | 1 | null;
  xpGained: number | null;
  ratingBefore: number | null;
  ratingAfter: number | null;
  unlocked: { id: string; title: string; xp: number }[];
}

export interface LastAct {
  seat: number;
  type: string;
  amount?: number;
  auto?: boolean;
}

export type ClientMsg =
  | { t: 'act'; a: unknown }
  | { t: 'start' }
  | { t: 'addBot' }
  | { t: 'fillBots' }
  | { t: 'removeBot'; seat: number }
  | { t: 'leave' }
  | { t: 'next' }
  | { t: 'rematch' }
  | { t: 'emote'; e: string }
  | { t: 'ping' };

export type ServerMsg =
  | { t: 'room'; room: RoomInfo; you: number | null }
  | {
      t: 'game';
      view: unknown;
      seq: number;
      awaiting: number[];
      /** Unix ms when the awaited human seats run out of time; null when nobody is on the clock. */
      deadline: number | null;
      paused: boolean;
      nextAt: number | null;
      nextVotes: number[];
      last: LastAct | null;
    }
  | { t: 'result'; results: PlayerResult[] }
  | { t: 'error'; code: string; message: string }
  | { t: 'emote'; seat: number; e: string }
  | { t: 'pong' };

export const EMOTES = ['👍', '😂', '😮', '😡', '🔥', '🤝'] as const;

export interface CreateRoomRequest {
  game: GameType;
  variant: string;
  maxPlayers: number;
  turnSeconds: 15 | 30 | 60;
  rules?: Record<string, unknown>;
}

export interface JoinResponse {
  code: string;
  ticket: string;
  /** Absolute wss:// URL to open with the ticket. */
  wsUrl: string;
}

export interface FriendEntry {
  id: string;
  firstName: string;
  username: string | null;
  photoUrl: string | null;
  level: number;
  lastSeenAt: string;
}

export interface FriendsResponse {
  friends: FriendEntry[];
  incoming: FriendEntry[];
  outgoing: FriendEntry[];
}

export interface HistoryEntry {
  gameId: string;
  gameType: GameType;
  variant: string;
  finishedAt: string;
  durationS: number;
  rated: boolean;
  result: 'win' | 'loss' | 'draw' | 'abandoned';
  place: number | null;
  score: number | null;
  xpGained: number;
  ratingDelta: number;
  players: { firstName: string; result: string; seat: number }[];
}

export interface ProgressResponse {
  missions: { id: string; title: string; description: string; goal: number; xpReward: number; progress: number; completed: boolean; claimed: boolean }[];
  achievements: { id: string; title: string; description: string; icon: string; goal: number; xpReward: number; progress: number; unlockedAt: string | null }[];
}
