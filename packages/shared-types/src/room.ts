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
  /** Premium is active: gold name, premium emotes and the entrance animation. */
  premium?: boolean;
  /** Avatar frame id ('none' when there is none). */
  frame?: string;
  /** Title id ('none' when there is none). */
  title?: string;
  /** Victory animation id the others see when this player wins. */
  win?: string;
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
  /** Lobby: pending requests to swap seats between two players (seat numbers). */
  swaps: { from: number; to: number }[];
  /** Premium room design: the host's table cloth, shown to everyone in the room (null = each player's own). */
  felt?: string | null;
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
  | { t: 'chat'; text: string }
  /** Voice message: base64 audio recorded in the Mini App (see VOICE_* limits). */
  | { t: 'voice'; mime: string; data: string; ms: number }
  /** Ask for the audio of an earlier voice message (after a reconnect). */
  | { t: 'voiceGet'; id: number }
  /** Lobby: sit on another seat. Empty or bot seat: moves at once; a player's seat: asks them to swap. */
  | { t: 'seat'; to: number }
  /** Lobby: answer a swap request from the player on seat `from`. */
  | { t: 'swapAnswer'; from: number; accept: boolean }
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
  | { t: 'chat'; message: ChatMessage }
  | { t: 'chatHistory'; messages: ChatMessage[] }
  | { t: 'voiceData'; id: number; mime: string; data: string }
  | { t: 'pong' };

/** A table chat line. Text is plain (rendered as text, never as HTML). */
export interface ChatMessage {
  id: number;
  seat: number;
  name: string;
  text: string;
  at: number;
  /** Set for a voice message (the audio itself travels separately as `voiceData`). */
  voice?: { ms: number };
}

export const VOICE_MAX_MS = 15_000;
/** Decoded audio size cap (15 s at ~32 kbit/s is about 60 KB). */
export const VOICE_MAX_BYTES = 120_000;

/** Validates an untrusted voice message; returns the cleaned fields or null. */
export function checkVoice(mime: unknown, data: unknown, ms: unknown): { mime: string; data: string; ms: number } | null {
  if (typeof mime !== 'string' || typeof data !== 'string' || typeof ms !== 'number') return null;
  if (mime.length > 64 || !/^audio\/(webm|ogg|mp4|mpeg|aac|x-m4a)(;\s*codecs="?[\w.,-]+"?)?$/i.test(mime)) return null;
  if (!Number.isFinite(ms) || ms < 300 || ms > VOICE_MAX_MS + 1000) return null;
  if (data.length < 100 || data.length > Math.ceil((VOICE_MAX_BYTES * 4) / 3) + 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return null;
  return { mime, data, ms: Math.round(ms) };
}

export const CHAT_MAX_LENGTH = 200;

/**
 * Cleans an untrusted chat line: control and bidi-override characters removed, whitespace collapsed,
 * length capped. Returns null when nothing is left.
 */
export function cleanChatText(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const text = input
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  return Array.from(text).slice(0, CHAT_MAX_LENGTH).join('');
}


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
