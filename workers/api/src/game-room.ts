import { DurableObject } from 'cloudflare:workers';
import { createRng, kozelBotClaim, ONLINE_GAMES, type OnlineGame } from '@card-arena/game-engines';
import type { ChatMessage, ClientMsg, GameType, LastAct, PlayerResult, RoomInfo, RoomSeat, ServerMsg } from '@card-arena/shared-types';
import { checkVoice, cleanChatText, emoteNeedsPremium, EMOTE_GAP_MS, isEmote } from '@card-arena/shared-types';
import type { Env } from './env';
import { rpc } from './supabase';

/**
 * One Durable Object per room: the single authority for the lobby and the game.
 * - Clients hold a hibernatable WebSocket; the seat is bound to the authenticated user id from the ticket.
 * - Every move is re-validated by the engine; each player receives only their own view.
 * - Turn timers, bot moves and "next deal" pauses run on the DO alarm.
 * - Final results are written to Postgres from here (never from a client).
 */

export interface RoomInit {
  code: string;
  roomId: string | null;
  game: GameType;
  variant: string;
  rules: Record<string, unknown>;
  maxPlayers: number;
  turnSeconds: number;
  visibility: 'private' | 'matchmaking';
  hostId: string | null;
}

interface Seat {
  kind: 'empty' | 'human' | 'bot';
  userId: string | null;
  name: string;
  photoUrl: string | null;
  level: number | null;
  rating: number | null;
  auto: boolean;
  timeouts: number;
  premium?: boolean;
  frame?: string;
  title?: string;
  win?: string;
  felt?: string | null;
}

interface Stored extends RoomInit {
  status: 'lobby' | 'playing' | 'finished';
  seats: Seat[];
  createdAt: number;
  lobbySince: number;
  state: unknown;
  seq: number;
  matchNo: number;
  startedAt: number | null;
  deadline: number | null;
  botAt: number | null;
  nextAt: number | null;
  nextVotes: number[];
  last: LastAct | null;
  results: PlayerResult[] | null;
  rated: boolean;
  /** Humans who were in the room when the match started (for the "played with a friend" mission). */
  withFriend: boolean;
  /** Last table chat lines (kept for reconnects and late joiners). */
  chat?: ChatMessage[];
  chatSeq?: number;
  /** Ids of voice messages whose audio is kept in storage under `voice:<id>` (oldest first). */
  voiceIds?: number[];
  /** Lobby seat swap requests, by user id. */
  swaps?: { from: string; to: string; at: number }[];
}

interface Attachment {
  userId: string;
}

const BOT_NAMES = ['Бот Миша', 'Бот Оля', 'Бот Дима', 'Бот Катя', 'Бот Саша'];
const BOT_DELAY_MS = 900;
const AUTO_DELAY_MS = 700;
const NEXT_DEAL_MS = 7000;
const MAX_TIMEOUTS = 3;
const IDLE_CLEANUP_MS = 30 * 60_000;
const MSG_BUDGET = 30; // messages per 10 s per connection
const CHAT_KEEP = 50;
const SWAP_TTL_MS = 60_000;
const VOICE_KEEP = 20;
const MAX_RAW = 4096;
const MAX_RAW_VOICE = 170_000;
const CHAT_GAP_MS = 1000; // at most one chat line per second per player
const CHAT_BURST = 6; // ...and 6 per 20 s

const emptySeat = (): Seat => ({ kind: 'empty', userId: null, name: 'Свободно', photoUrl: null, level: null, rating: null, auto: false, timeouts: 0 });

export class GameRoom extends DurableObject<Env> {
  private room: Stored | null = null;
  private lastEmote = new Map<string, number>();
  private budget = new Map<WebSocket, { n: number; at: number }>();
  private chatRate = new Map<string, number[]>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get<Stored>('room')) ?? null;
    });
  }

  private get game(): OnlineGame<any, any, any> {
    return ONLINE_GAMES[this.room!.game];
  }

  private async save() {
    await this.ctx.storage.put('room', this.room);
  }

  // ------------------------------------------------------------------ HTTP (from the Worker only)
  override async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/init' && req.method === 'POST') {
      const init = (await req.json()) as RoomInit;
      await this.ctx.storage.deleteAll();
      this.room = {
        ...init,
        status: 'lobby',
        seats: Array.from({ length: init.maxPlayers }, emptySeat),
        createdAt: Date.now(),
        lobbySince: Date.now(),
        state: null,
        seq: 0,
        matchNo: 0,
        startedAt: null,
        deadline: null,
        botAt: null,
        nextAt: null,
        nextVotes: [],
        last: null,
        results: null,
        rated: true,
        withFriend: false,
      };
      await this.save();
      await this.schedule();
      return Response.json({ ok: true });
    }
    if (!this.room) return Response.json({ error: 'room not found' }, { status: 404 });
    if (url.pathname === '/info') return Response.json(this.info());
    if (url.pathname === '/ws') return this.openSocket(req);
    return new Response('not found', { status: 404 });
  }

  private openSocket(req: Request): Response {
    if (req.headers.get('upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    let player: { id: string; name: string; photo: string | null; level: number; rating: number; premium?: boolean; frame?: string; title?: string; win?: string; felt?: string | null } | null = null;
    try {
      player = JSON.parse(decodeURIComponent(req.headers.get('x-player') ?? 'null'));
    } catch {
      player = null;
    }
    if (!player) return new Response('forbidden', { status: 403 });
    const r = this.room!;
    let seat = r.seats.findIndex((s) => s.userId === player.id);
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server, [player.id]);
    server.serializeAttachment({ userId: player.id } satisfies Attachment);

    if (seat < 0) {
      const free = r.seats.findIndex((s) => s.kind === 'empty');
      if (r.status !== 'lobby' || free < 0) {
        this.send(server, { t: 'error', code: r.status === 'lobby' ? 'room_full' : 'in_progress', message: r.status === 'lobby' ? 'Комната заполнена' : 'Игра уже идёт' });
        server.close(4001, 'cannot join');
        return new Response(null, { status: 101, webSocket: client });
      }
      seat = free;
      r.seats[seat] = { kind: 'human', userId: player.id, name: player.name, photoUrl: player.photo, level: player.level, rating: player.rating, auto: false, timeouts: 0, ...looks(player) };
      if (!r.hostId && r.visibility === 'private') r.hostId = player.id;
    } else {
      // Reconnect: refresh the profile and take back control from the autopilot if they come back mid-game.
      const s = r.seats[seat]!;
      Object.assign(s, { name: player.name, photoUrl: player.photo, level: player.level, timeouts: 0, ...looks(player) });
      if (r.status === 'playing') s.auto = false;
    }
    this.send(server, { t: 'chatHistory', messages: r.chat ?? [] });
    const full = r.status === 'lobby' && r.visibility === 'matchmaking' && r.seats.every((x) => x.kind !== 'empty');
    this.ctx.waitUntil(this.afterChange(true).then(() => (full && this.room?.status === 'lobby' ? this.startMatch() : undefined)));
    return new Response(null, { status: 101, webSocket: client });
  }

  // ------------------------------------------------------------------ WebSocket events
  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const r = this.room;
    if (!r) return;
    const att = ws.deserializeAttachment() as Attachment | null;
    if (!att) return;
    // Only voice messages may be large (they carry the audio).
    if (typeof raw !== 'string' || raw.length > (raw.startsWith('{"t":"voice"') ? MAX_RAW_VOICE : MAX_RAW)) {
      return this.send(ws, { t: 'error', code: 'bad_message', message: 'Слишком длинное сообщение' });
    }
    const b = this.budget.get(ws) ?? { n: 0, at: Date.now() };
    if (Date.now() - b.at > 10_000) Object.assign(b, { n: 0, at: Date.now() });
    if (++b.n > MSG_BUDGET) return this.send(ws, { t: 'error', code: 'rate_limited', message: 'Слишком много действий' });
    this.budget.set(ws, b);

    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw) as ClientMsg;
    } catch {
      return this.send(ws, { t: 'error', code: 'bad_message', message: 'Неверный формат' });
    }
    const seat = r.seats.findIndex((s) => s.userId === att.userId);
    if (msg.t === 'ping') return this.send(ws, { t: 'pong' });
    if (seat < 0) return this.send(ws, { t: 'error', code: 'not_seated', message: 'Вы не за столом' });
    const isHost = r.hostId === att.userId;
    const fail = (code: string, message: string) => this.send(ws, { t: 'error', code, message });

    switch (msg.t) {
      case 'act': {
        if (r.status !== 'playing') return fail('not_playing', 'Игра не идёт');
        const action = this.game.parseAction(msg.a, seat);
        if (!action) return fail('bad_action', 'Неверный ход');
        try {
          this.applyMove(action, seat, false);
        } catch (e) {
          const code = (e as { code?: string }).code ?? 'illegal';
          return fail(code, 'Так нельзя');
        }
        r.seats[seat]!.timeouts = 0;
        return this.afterChange(false);
      }
      case 'start': {
        if (r.status !== 'lobby') return;
        if (r.visibility === 'private' && !isHost) return fail('not_host', 'Начать может только создатель комнаты');
        if (r.seats.some((s) => s.kind === 'empty')) return fail('not_full', 'Нужно заполнить все места (можно ботами)');
        return this.startMatch();
      }
      case 'addBot':
      case 'fillBots': {
        if (r.status !== 'lobby') return;
        const waited = Date.now() - r.lobbySince > 20_000;
        if (r.visibility === 'private' ? !isHost : !waited) return fail('not_allowed', 'Сейчас нельзя добавить ботов');
        const used = new Set(r.seats.map((s) => s.name));
        for (let i = 0; i < r.seats.length; i++) {
          if (r.seats[i]!.kind !== 'empty') continue;
          const name = BOT_NAMES.find((n) => !used.has(n)) ?? `Бот ${i + 1}`;
          used.add(name);
          r.seats[i] = { ...emptySeat(), kind: 'bot', name, level: null };
          if (msg.t === 'addBot') break;
        }
        await this.afterChange(true);
        if (r.visibility === 'matchmaking' && r.seats.every((s) => s.kind !== 'empty')) await this.startMatch();
        return;
      }
      case 'removeBot': {
        if (r.status !== 'lobby' || !isHost) return;
        const s = r.seats[msg.seat];
        if (s?.kind === 'bot') r.seats[msg.seat] = emptySeat();
        return this.afterChange(true);
      }
      case 'seat': {
        if (r.status !== 'lobby') return fail('not_lobby', 'Места меняют до начала игры');
        const to = msg.to;
        if (!Number.isInteger(to) || to < 0 || to >= r.seats.length || to === seat) return;
        const target = r.seats[to]!;
        if (target.kind === 'human') {
          const swaps = this.liveSwaps().filter((x) => x.from !== att.userId);
          swaps.push({ from: att.userId, to: target.userId!, at: Date.now() });
          r.swaps = swaps;
          return this.afterChange(true);
        }
        // Empty seat: move there; bot seat: the bot takes our old seat.
        const mine = r.seats[seat]!;
        r.seats[seat] = target.kind === 'bot' ? target : emptySeat();
        r.seats[to] = mine;
        r.swaps = this.liveSwaps().filter((x) => x.from !== att.userId && x.to !== att.userId);
        return this.afterChange(true);
      }
      case 'swapAnswer': {
        if (r.status !== 'lobby') return;
        const from = r.seats[msg.from];
        const req = from?.userId ? this.liveSwaps().find((x) => x.from === from.userId && x.to === att.userId) : undefined;
        if (!req) return fail('no_request', 'Запрос уже не действует');
        if (msg.accept) {
          const a = r.seats[msg.from]!;
          r.seats[msg.from] = r.seats[seat]!;
          r.seats[seat] = a;
          const moved = new Set([req.from, req.to]);
          r.swaps = this.liveSwaps().filter((x) => !moved.has(x.from) && !moved.has(x.to));
        } else {
          r.swaps = this.liveSwaps().filter((x) => x !== req);
        }
        return this.afterChange(true);
      }
      case 'leave': {
        if (r.status === 'playing') {
          r.seats[seat]!.auto = true; // the server finishes the game for them; counted as abandoned
        } else {
          r.seats[seat] = emptySeat();
          if (r.hostId === att.userId) r.hostId = r.visibility === 'private' ? (r.seats.find((s) => s.kind === 'human')?.userId ?? null) : null;
        }
        await this.afterChange(true);
        ws.close(1000, 'left');
        return;
      }
      case 'next': {
        if (r.status !== 'playing' || !r.nextAt) return;
        if (!r.nextVotes.includes(seat)) r.nextVotes.push(seat);
        const humans = r.seats.map((s, i) => (s.kind === 'human' && !s.auto && this.connected(s.userId!) ? i : -1)).filter((i) => i >= 0);
        if (humans.every((i) => r.nextVotes.includes(i))) r.nextAt = Date.now();
        await this.afterChange(false);
        return;
      }
      case 'rematch': {
        if (r.status !== 'finished') return;
        if (r.visibility === 'private' && !isHost) return fail('not_host', 'Реванш предлагает создатель комнаты');
        // Back to the lobby with everyone who is still here; empty seats for those who left.
        r.seats = r.seats.map((s) => (s.kind === 'human' && (!this.connected(s.userId!) || s.auto) ? emptySeat() : { ...s, auto: false, timeouts: 0 }));
        Object.assign(r, { status: 'lobby', state: null, results: null, last: null, deadline: null, botAt: null, nextAt: null, nextVotes: [], lobbySince: Date.now() });
        await this.afterChange(true);
        if (r.seats.every((s) => s.kind !== 'empty')) await this.startMatch();
        return;
      }
      case 'emote': {
        if (!isEmote(msg.e)) return;
        // Premium emotes: the flag comes from the signed ticket (checked against the database at join).
        if (emoteNeedsPremium(msg.e) && !r.seats[seat]?.premium) return fail('premium_required', 'Эта реакция доступна с Премиумом');
        const now = Date.now();
        if (now - (this.lastEmote.get(att.userId) ?? 0) < EMOTE_GAP_MS) return;
        this.lastEmote.set(att.userId, now);
        this.broadcast({ t: 'emote', seat, e: msg.e });
        return;
      }
      case 'chat': {
        const text = cleanChatText(msg.text);
        if (!text) return fail('bad_message', 'Пустое сообщение');
        if (!this.chatAllowed(att.userId)) return fail('chat_rate', 'Слишком часто, подождите немного');
        await this.addChatLine(seat, text);
        return;
      }
      case 'voice': {
        const v = checkVoice(msg.mime, msg.data, msg.ms);
        if (!v) return fail('voice_bad', 'Не удалось отправить голосовое сообщение');
        if (!this.chatAllowed(att.userId)) return fail('chat_rate', 'Слишком часто, подождите немного');
        const line = await this.addChatLine(seat, '', { ms: v.ms }, async (id) => {
          await this.ctx.storage.put(`voice:${id}`, { mime: v.mime, data: v.data });
          const ids = [...(r.voiceIds ?? []), id];
          const drop = ids.splice(0, Math.max(0, ids.length - VOICE_KEEP));
          r.voiceIds = ids;
          if (drop.length) await this.ctx.storage.delete(drop.map((x) => `voice:${x}`));
        });
        this.broadcast({ t: 'voiceData', id: line.id, mime: v.mime, data: v.data });
        return;
      }
      case 'voiceGet': {
        if (!Number.isInteger(msg.id)) return;
        const v = await this.ctx.storage.get<{ mime: string; data: string }>(`voice:${msg.id}`);
        if (!v) return fail('voice_gone', 'Голосовое сообщение уже недоступно');
        this.send(ws, { t: 'voiceData', id: msg.id, mime: v.mime, data: v.data });
        return;
      }
      default:
        return fail('bad_message', 'Неизвестная команда');
    }
  }

  override async webSocketClose(ws: WebSocket) {
    this.budget.delete(ws);
    const r = this.room;
    if (!r) return;
    const att = ws.deserializeAttachment() as Attachment | null;
    // A matchmaking lobby frees the seat at once so the queue keeps moving.
    if (att && r.status === 'lobby' && r.visibility === 'matchmaking' && !this.connected(att.userId, ws)) {
      const i = r.seats.findIndex((s) => s.userId === att.userId);
      if (i >= 0) r.seats[i] = emptySeat();
    }
    await this.afterChange(true);
  }

  override async webSocketError(ws: WebSocket) {
    await this.webSocketClose(ws);
  }

  // ------------------------------------------------------------------ game flow
  private async startMatch() {
    const r = this.room!;
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
    r.state = this.game.create(r.seats.length, seed, r.variant, r.rules);
    r.status = 'playing';
    r.matchNo += 1;
    r.startedAt = Date.now();
    r.seq = 0;
    r.results = null;
    r.last = null;
    r.nextAt = null;
    r.nextVotes = [];
    r.seats.forEach((s) => Object.assign(s, { auto: false, timeouts: 0 }));
    const humans = r.seats.filter((s) => s.kind === 'human').length;
    r.rated = humans === r.seats.length && humans >= 2;
    r.withFriend = r.visibility === 'private' && humans >= 2;
    if (r.roomId) this.ctx.waitUntil(rpc(this.env, 'set_room_status', { p_room_id: r.roomId, p_status: 'playing' }).catch(() => undefined));
    await this.afterChange(true, true);
  }

  private applyMove(action: { type: string; amount?: number }, seat: number, auto: boolean) {
    const r = this.room!;
    r.state = this.game.apply(r.state, action);
    r.seq += 1;
    r.last = { seat, type: action.type, ...(typeof action.amount === 'number' ? { amount: action.amount } : {}), ...(auto ? { auto: true } : {}) };
  }

  /** Who the server should move for right now: bots and seats on autopilot. */
  private autoSeats(awaiting: number[]): number[] {
    const r = this.room!;
    return awaiting.filter((i) => r.seats[i]!.kind === 'bot' || r.seats[i]!.auto);
  }

  private async afterChange(roomChanged: boolean, resetClock = true) {
    const r = this.room!;
    if (r.status === 'playing' && this.game.finished(r.state)) {
      await this.finish();
      roomChanged = true; // status + results go out with the room message
    }
    if (r.status === 'playing') {
      const g = this.game;
      if (g.paused(r.state)) {
        r.deadline = null;
        r.botAt = null;
        if (!r.nextAt) {
          r.nextAt = Date.now() + NEXT_DEAL_MS;
          r.nextVotes = [];
        }
      } else {
        r.nextAt = null;
        const awaiting = g.awaiting(r.state);
        const humans = awaiting.filter((i) => r.seats[i]!.kind === 'human' && !r.seats[i]!.auto);
        const bots = this.autoSeats(awaiting);
        const kozelClaim = r.game === 'kozel' && r.seats.some((s, i) => (s.kind === 'bot' || s.auto) && kozelBotClaim(r.state as never, i, Math.random));
        r.botAt = bots.length || kozelClaim ? Date.now() + (bots.every((i) => r.seats[i]!.auto) && !kozelClaim ? AUTO_DELAY_MS : BOT_DELAY_MS) : null;
        if (humans.length === 0) r.deadline = null;
        else if (resetClock || !r.deadline) r.deadline = Date.now() + r.turnSeconds * 1000;
      }
    } else {
      r.deadline = r.botAt = r.nextAt = null;
    }
    await this.save();
    await this.schedule();
    if (roomChanged) this.broadcastRoom();
    if (r.status !== 'lobby' && r.state) this.broadcastGame();
  }

  private async finish() {
    const r = this.room!;
    const out = this.game.outcome(r.state);
    r.status = 'finished';
    const results: PlayerResult[] = out.map((o) => {
      const s = r.seats[o.seat]!;
      const abandoned = s.kind === 'human' && s.auto && o.result !== 'win';
      return {
        seat: o.seat, name: s.name, isBot: s.kind === 'bot',
        result: abandoned ? 'abandoned' : o.result, place: o.place, score: o.score, team: o.team,
        xpGained: null, ratingBefore: null, ratingAfter: null, unlocked: [],
      };
    });
    r.results = results;
    const humans = results.filter((x) => !x.isBot);
    if (humans.length) {
      try {
        const res = await rpc<{ players: { userId: string; xpGained: number; ratingBefore: number; ratingAfter: number; unlocked: PlayerResult['unlocked'] }[] }>(
          this.env,
          'record_game_result',
          {
            p_room_id: r.roomId,
            p_payload: {
              matchKey: `${r.code}:${r.createdAt}:${r.matchNo}`,
              gameType: r.game,
              variant: r.variant,
              rules: r.rules,
              rated: r.rated,
              withFriend: r.withFriend,
              playerCount: r.seats.length,
              startedAt: new Date(r.startedAt ?? Date.now()).toISOString(),
              finishedAt: new Date().toISOString(),
              summary: { scores: results.map((x) => ({ seat: x.seat, result: x.result, score: x.score })) },
              players: humans.map((x) => ({ userId: r.seats[x.seat]!.userId, seat: x.seat, team: x.team, result: x.result, place: x.place, score: x.score })),
            },
          },
        );
        for (const p of res.players ?? []) {
          const x = results.find((y) => r.seats[y.seat]!.userId === p.userId);
          if (x) Object.assign(x, { xpGained: p.xpGained, ratingBefore: p.ratingBefore, ratingAfter: p.ratingAfter, unlocked: p.unlocked ?? [] });
        }
      } catch (e) {
        console.error('record_game_result failed', e);
      }
    }
  }

  // ------------------------------------------------------------------ timers
  private async schedule() {
    const r = this.room!;
    const times = [r.deadline, r.botAt, r.nextAt].filter((x): x is number => typeof x === 'number');
    if (!this.ctx.getWebSockets().length) times.push(Date.now() + IDLE_CLEANUP_MS);
    if (times.length) await this.ctx.storage.setAlarm(Math.min(...times));
    else await this.ctx.storage.deleteAlarm();
  }

  override async alarm() {
    const r = this.room;
    if (!r) return;
    const now = Date.now();
    if (!this.ctx.getWebSockets().length && now - Math.max(r.lobbySince, r.startedAt ?? 0) > IDLE_CLEANUP_MS - 1000 && r.status !== 'playing') {
      // Nobody is here: forget the room.
      if (r.roomId && r.status === 'lobby') await rpc(this.env, 'set_room_status', { p_room_id: r.roomId, p_status: 'abandoned' }).catch(() => undefined);
      await this.ctx.storage.deleteAll();
      this.room = null;
      return;
    }
    if (r.status !== 'playing') return this.schedule();
    const g = this.game;
    const rng = Math.random;

    if (r.nextAt && now >= r.nextAt - 50) {
      r.state = g.next(r.state);
      r.seq += 1;
      r.nextAt = null;
      r.nextVotes = [];
      r.last = null;
      return this.afterChange(false);
    }
    if (r.botAt && now >= r.botAt - 50) {
      // Bots / autopilot move one at a time so humans can follow.
      if (r.game === 'kozel') {
        for (let i = 0; i < r.seats.length; i++) {
          const s = r.seats[i]!;
          if (s.kind !== 'bot' && !s.auto) continue;
          const claim = kozelBotClaim(r.state as never, i, rng);
          if (claim) {
            this.applyMove(claim, i, false);
            return this.afterChange(false);
          }
        }
      }
      for (const seat of this.autoSeats(g.awaiting(r.state))) {
        const a = g.auto(r.state, seat, rng);
        if (!a) continue;
        try {
          this.applyMove(a, seat, r.seats[seat]!.kind !== 'bot');
          return this.afterChange(false);
        } catch (e) {
          console.error('auto move rejected', e);
        }
      }
      r.botAt = null;
    }
    if (r.deadline && now >= r.deadline - 50) {
      // Time is up: the server moves for the first awaited human. Repeated timeouts switch them to autopilot.
      for (const seat of g.awaiting(r.state)) {
        const s = r.seats[seat]!;
        if (s.kind !== 'human' || s.auto) continue;
        const a = g.auto(r.state, seat, rng);
        if (!a) continue;
        s.timeouts += 1;
        if (s.timeouts >= MAX_TIMEOUTS) s.auto = true;
        this.applyMove(a, seat, true);
        return this.afterChange(s.auto);
      }
      r.deadline = null;
    }
    await this.save();
    await this.schedule();
  }

  // ------------------------------------------------------------------ output
  private connected(userId: string, except?: WebSocket): boolean {
    return this.ctx.getWebSockets(userId).some((w) => w !== except && w.readyState === WebSocket.OPEN);
  }

  /** Chat flood control shared by text and voice: one line per second and a few per 20 s per player. */
  private chatAllowed(userId: string): boolean {
    const now = Date.now();
    const times = (this.chatRate.get(userId) ?? []).filter((t) => now - t < 20_000);
    if ((times.length && now - times[times.length - 1]! < CHAT_GAP_MS) || times.length >= CHAT_BURST) return false;
    times.push(now);
    this.chatRate.set(userId, times);
    return true;
  }

  private async addChatLine(seat: number, text: string, voice?: { ms: number }, store?: (id: number) => Promise<void>) {
    const r = this.room!;
    r.chatSeq = (r.chatSeq ?? 0) + 1;
    const line: ChatMessage = { id: r.chatSeq, seat, name: r.seats[seat]!.name, text, at: Date.now(), ...(voice ? { voice } : {}) };
    if (store) await store(line.id);
    r.chat = [...(r.chat ?? []), line].slice(-CHAT_KEEP);
    await this.save();
    this.broadcast({ t: 'chat', message: line });
    return line;
  }

  /** Swap requests that are recent and whose two players are both still seated. */
  private liveSwaps() {
    const r = this.room!;
    const now = Date.now();
    const seated = new Set(r.seats.filter((s) => s.kind === 'human').map((s) => s.userId));
    return (r.swaps ?? []).filter((x) => now - x.at < SWAP_TTL_MS && seated.has(x.from) && seated.has(x.to));
  }

  private info(): RoomInfo {
    const r = this.room!;
    const seats: RoomSeat[] = r.seats.map((s, seat) => ({
      seat, kind: s.kind, userId: s.userId, name: s.name, photoUrl: s.photoUrl, level: s.level, rating: s.rating,
      connected: s.kind === 'bot' || (s.userId ? this.connected(s.userId) : false), auto: s.auto,
      ...(s.kind === 'human' ? { premium: !!s.premium, frame: s.frame ?? 'none', title: s.title ?? 'none', win: s.win ?? 'win-confetti' } : {}),
    }));
    const host = r.hostId ? r.seats.find((s) => s.userId === r.hostId) : undefined;
    return {
      code: r.code, game: r.game, variant: r.variant, rules: r.rules, maxPlayers: r.maxPlayers, turnSeconds: r.turnSeconds,
      visibility: r.visibility, hostId: r.hostId, status: r.status, seats, createdAt: r.createdAt,
      rated: r.status === 'lobby' ? seats.every((s) => s.kind !== 'bot') : r.rated, matchNo: r.matchNo,
      felt: host?.premium && host.felt && host.felt !== 'none' ? host.felt : null,
      swaps: r.status === 'lobby'
        ? this.liveSwaps().map((x) => ({ from: r.seats.findIndex((s) => s.userId === x.from), to: r.seats.findIndex((s) => s.userId === x.to) }))
        : [],
    };
  }

  private send(ws: WebSocket, msg: ServerMsg) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* closed */
    }
  }

  private broadcast(msg: ServerMsg) {
    const text = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(text);
      } catch {
        /* closed */
      }
    }
  }

  private broadcastRoom() {
    const info = this.info();
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Attachment | null;
      const you = att ? info.seats.findIndex((s) => s.userId === att.userId) : -1;
      this.send(ws, { t: 'room', room: info, you: you >= 0 ? you : null });
      if (this.room!.status === 'finished' && this.room!.results) this.send(ws, { t: 'result', results: this.room!.results });
    }
  }

  private broadcastGame() {
    const r = this.room!;
    const g = this.game;
    const awaiting = g.paused(r.state) || g.finished(r.state) ? [] : g.awaiting(r.state);
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Attachment | null;
      const seat = att ? r.seats.findIndex((s) => s.userId === att.userId) : -1;
      if (seat < 0) continue;
      this.send(ws, {
        t: 'game', view: g.view(r.state, seat), seq: r.seq, awaiting, deadline: r.deadline,
        paused: g.paused(r.state), nextAt: r.nextAt, nextVotes: r.nextVotes, last: r.last,
      });
    }
  }
}

/** Single coordinator per (game, variant, players) queue: hands out the room that is currently filling up. */
export class Matchmaker extends DurableObject<Env> {
  override async fetch(req: Request): Promise<Response> {
    const body = (await req.json()) as { create: Omit<RoomInit, 'code' | 'roomId' | 'hostId' | 'visibility'> };
    return this.ctx.blockConcurrencyWhile(async () => {
      const open = await this.ctx.storage.get<string>('open');
      if (open) {
        const res = await this.env.ROOMS!.get(this.env.ROOMS!.idFromName(open)).fetch('https://room/info');
        if (res.ok) {
          const info = (await res.json()) as RoomInfo;
          if (info.status === 'lobby' && info.seats.some((s) => s.kind === 'empty') && Date.now() - info.createdAt < 10 * 60_000) {
            return Response.json({ code: open });
          }
        }
      }
      const code = await createRoom(this.env, { ...body.create, visibility: 'matchmaking', hostId: null });
      await this.ctx.storage.put('open', code);
      return Response.json({ code });
    });
  }
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

/** Registers the room in Postgres (unique live code) and initialises its Durable Object. */
export async function createRoom(env: Env, init: Omit<RoomInit, 'code' | 'roomId'>): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode();
    let roomId: string;
    try {
      roomId = await rpc<string>(env, 'create_room', {
        p_owner: init.hostId,
        p_code: code,
        p_game: init.game,
        p_variant: init.variant,
        p_visibility: init.visibility,
        p_max: init.maxPlayers,
        p_rules: init.rules,
      });
    } catch (e) {
      if (/code_taken/.test(String((e as Error).message))) continue;
      throw e;
    }
    const stub = env.ROOMS!.get(env.ROOMS!.idFromName(code));
    const res = await stub.fetch('https://room/init', { method: 'POST', body: JSON.stringify({ ...init, code, roomId } satisfies RoomInit) });
    if (!res.ok) throw new Error('room init failed');
    return code;
  }
  throw new Error('could not allocate a room code');
}

/** Cosmetics from the signed ticket; anything unexpected is dropped. */
function looks(p: { premium?: unknown; frame?: unknown; title?: unknown; win?: unknown; felt?: unknown }) {
  const id = (v: unknown) => (typeof v === 'string' && /^[a-z0-9-]{1,32}$/.test(v) ? v : 'none');
  const win = id(p.win);
  return {
    premium: p.premium === true, frame: id(p.frame), title: id(p.title),
    win: win === 'none' ? 'win-confetti' : win,
    felt: p.premium === true && typeof p.felt === 'string' ? id(p.felt) : null,
  };
}
