import { playSoundEmote } from '../lib/sound';
import type { ChatMessage, ClientMsg, LastAct, PlayerResult, RoomInfo, ServerMsg } from '@card-arena/shared-types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiRequestError, errorText } from '../lib/api';
import { haptic } from '../lib/telegram';
import { sfx } from '../lib/sound';
import { tr } from '../i18n';

export interface GameFrame {
  view: unknown;
  seq: number;
  awaiting: number[];
  deadline: number | null;
  paused: boolean;
  nextAt: number | null;
  nextVotes: number[];
  last: LastAct | null;
}

export type Connection = 'connecting' | 'open' | 'reconnecting' | 'closed';

/** Errors after which reconnecting makes no sense. */
const FATAL = new Set(['room_full', 'in_progress', 'not_found']);

/**
 * One online room: joins over HTTP (gets a short-lived ticket), keeps a WebSocket open and reconnects with
 * a fresh ticket when it drops. The server is the only source of truth: we just render what it sends.
 */
export function useOnlineRoom(code: string) {
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [you, setYou] = useState<number | null>(null);
  const [frame, setFrame] = useState<GameFrame | null>(null);
  const [results, setResults] = useState<PlayerResult[] | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [conn, setConn] = useState<Connection>('connecting');
  /** Why the last connection attempt failed (shown while we keep retrying). */
  const [problem, setProblem] = useState<string | null>(null);
  const retryNowRef = useRef<() => void>(() => undefined);
  const [emotes, setEmotes] = useState<Record<number, { e: string; id: number }>>({});
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [unread, setUnread] = useState(0);
  const [chatError, setChatError] = useState<string | null>(null);
  /** Audio of voice messages by chat line id (base64). */
  const [voices, setVoices] = useState<Record<number, { mime: string; data: string }>>({});
  const chatOpenRef = useRef(false);
  const youRef = useRef<number | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const alive = useRef(true);
  const seqRef = useRef(-1);
  const statusRef = useRef<RoomInfo['status'] | null>(null);

  useEffect(() => {
    alive.current = true;
    // Per-effect flag: a connect() still awaiting its ticket must not open a socket after this effect is gone.
    let cancelled = false;
    const live = () => alive.current && !cancelled;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let ping: ReturnType<typeof setInterval> | null = null;

    const connect = async () => {
      if (!live()) return;
      setConn(retry ? 'reconnecting' : 'connecting');
      let join;
      try {
        join = await api.joinRoom(code);
      } catch (e) {
        if (e instanceof ApiRequestError && (e.status === 404 || e.status === 400)) {
          setFatal(e.status === 404 ? tr('Комната не найдена или уже закрыта') : e.message);
          setConn('closed');
          return;
        }
        setProblem(errorText(e, tr('Не удалось войти в комнату')));
        return schedule();
      }
      if (!live()) return;
      const ws = new WebSocket(`${join.wsUrl}?ticket=${encodeURIComponent(join.ticket)}`);
      wsRef.current = ws;
      let opened = false;
      ws.onopen = () => {
        opened = true;
        retry = 0;
        setProblem(null);
        setConn('open');
        ping = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ t: 'ping' })), 25_000);
      };
      ws.onmessage = (ev) => {
        let m: ServerMsg;
        try {
          m = JSON.parse(String(ev.data)) as ServerMsg;
        } catch {
          return;
        }
        switch (m.t) {
          case 'room':
            setRoom(m.room);
            statusRef.current = m.room.status;
            setYou(m.you);
            youRef.current = m.you;
            if (m.room.status === 'lobby') {
              setFrame(null);
              setResults(null);
              seqRef.current = -1;
            }
            break;
          case 'game':
            if (m.seq !== seqRef.current && m.last && seqRef.current >= 0) sfx.card();
            seqRef.current = m.seq;
            setError(null);
            setFrame({ view: m.view, seq: m.seq, awaiting: m.awaiting, deadline: m.deadline, paused: m.paused, nextAt: m.nextAt, nextVotes: m.nextVotes, last: m.last });
            break;
          case 'result':
            setResults(m.results);
            break;
          case 'error':
            if (m.code === 'chat_rate' || m.code.startsWith('voice_') || (m.code === 'bad_message' && m.message === 'Пустое сообщение')) {
              setChatError(tr(m.message));
            } else if (FATAL.has(m.code)) {
              setFatal(tr(m.message));
              alive.current = false;
            } else {
              haptic.notify('error');
              setError({ code: m.code, message: m.message });
            }
            break;
          case 'emote':
            setEmotes((cur) => ({ ...cur, [m.seat]: { e: m.e, id: Date.now() } }));
            if (m.e.startsWith('snd:')) playSoundEmote(m.e);
            break;
          case 'chatHistory':
            setChat(m.messages);
            break;
          case 'voiceData':
            setVoices((cur) => ({ ...cur, [m.id]: { mime: m.mime, data: m.data } }));
            break;
          case 'chat': {
            const line = m.message;
            setChat((cur) => (cur.some((x) => x.id === line.id) ? cur : [...cur, line].slice(-50)));
            setChatError(null);
            if (line.seat !== youRef.current) {
              if (!chatOpenRef.current) setUnread((n) => n + 1);
              sfx.tap();
            }
            break;
          }
          default:
            break;
        }
      };
      ws.onclose = (ev) => {
        if (ping) clearInterval(ping);
        if (wsRef.current === ws) wsRef.current = null;
        if (ev.code === 1000 && ev.reason === 'left') alive.current = false;
        if (!live()) return setConn('closed');
        if (!opened) setProblem(tr('Игровой сервер не отвечает (код {0})', { 0: ev.code }));
        schedule();
      };
    };

    const schedule = () => {
      if (!live()) return;
      setConn('reconnecting');
      retry += 1;
      timer = setTimeout(connect, Math.min(10_000, 500 * 2 ** Math.min(retry, 5)));
    };

    retryNowRef.current = () => {
      if (timer) clearTimeout(timer);
      retry = 0;
      connect();
    };
    connect();
    return () => {
      cancelled = true;
      alive.current = false;
      if (timer) clearTimeout(timer);
      if (ping) clearInterval(ping);
      // Walking away from a lobby frees the seat; mid-game the seat stays (reconnect or autopilot).
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN && statusRef.current === 'lobby') ws.send(JSON.stringify({ t: 'leave' }));
      ws?.close(1000, 'unmount');
      wsRef.current = null;
    };
  }, [code]);

  // Emote bubbles fade out after a few seconds.
  useEffect(() => {
    const ids = Object.keys(emotes);
    if (!ids.length) return;
    const t = setTimeout(() => setEmotes({}), 3000);
    return () => clearTimeout(t);
  }, [emotes]);

  const send = useCallback((msg: ClientMsg) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setError({ code: 'offline', message: tr('Нет соединения — переподключаемся…') });
      return false;
    }
    ws.send(JSON.stringify(msg));
    return true;
  }, []);

  const setChatOpen = useCallback((open: boolean) => {
    chatOpenRef.current = open;
    if (open) setUnread(0);
  }, []);

  return {
    room, you, frame, results, error, clearError: () => setError(null), fatal, conn, problem, retryNow: () => retryNowRef.current(), emotes, send,
    chat, unread, chatError, setChatOpen, voices, setChatError,
  };
}

export type OnlineRoom = ReturnType<typeof useOnlineRoom>;
