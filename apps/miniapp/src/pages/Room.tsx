import type { durak, g108, kozel, thousand } from '@card-arena/game-engines';
import { durak as D, g108 as G, kozel as K, thousand as T } from '@card-arena/game-engines';
import { EMOTES_FREE, EMOTES_PREMIUM, GAMES, SOUND_EMOTE_INFO, SOUND_EMOTES_FREE, SOUND_EMOTES_PREMIUM, TABLE_SKIN_INFO, isSoundEmote, type FriendEntry, type PlayerResult, type RoomInfo, type TableSkin } from '@card-arena/shared-types';
import { PremiumBurst, TitleLabel } from '../components/Economy';
import { premiumOf } from '../lib/cosmetics';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeftRight, Bot, Check, Copy, Crown, Loader2, LogOut, Plus, RotateCcw, Send, Smile, Trophy, UserPlus, Users, WifiOff, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { Avatar } from '../components/Avatar';
import { Badge, Button, cx, Glass } from '../components/ui';
import { DurakTable, type DurakGame } from '../game/DurakTable';
import { HumanNames, ResultModal, SeatLooks } from '../game/parts';
import { bubbleFor, errorText as durakErrorText } from '../game/useBotGame';
import type { TableGame } from '../game/useLocalGame';
import { useOnlineRoom, type GameFrame, type OnlineRoom } from '../game/useOnlineRoom';
import { api } from '../lib/api';
import { haptic, shareInvite } from '../lib/telegram';
import { sfx } from '../lib/sound';
import { useMe, useSession } from '../state/session';
import { errorText as g108ErrorText, G108Table } from './G108Game';
import { errorText as kozelErrorText, KozelTable } from './KozelGame';
import { errorText as thousandErrorText, ThousandTable } from './ThousandGame';
import { ScoreSheet, sheetFor, type Sheet } from '../game/ScoreSheet';
import { Chat } from '../game/Chat';
import { tr } from '../i18n';

export const LAST_ROOM_KEY = 'ca:lastRoom';

const GAME = Object.fromEntries(GAMES.map((g) => [g.id, g]));

export function RoomPage() {
  const { code = '' } = useParams();
  if (!/^[A-Z0-9]{6}$/.test(code)) return <Navigate to="/play" replace />;
  return <Room key={code} code={code} />;
}

function Room({ code }: { code: string }) {
  const r = useOnlineRoom(code);
  const navigate = useNavigate();
  const { room, you, frame } = r;

  useEffect(() => {
    try {
      localStorage.setItem(LAST_ROOM_KEY, code);
    } catch {
      /* private mode */
    }
  }, [code]);

  const leave = () => {
    r.send({ t: 'leave' });
    try {
      localStorage.removeItem(LAST_ROOM_KEY);
    } catch {
      /* ignore */
    }
    navigate('/play');
  };

  if (r.fatal) {
    return (
      <Centered>
        <WifiOff className="size-10 text-muted" />
        <p className="mt-3 text-lg font-bold">{r.fatal}</p>
        <Button className="mt-5" onClick={() => navigate('/play')}>{tr('К играм')}</Button>
      </Centered>
    );
  }
  if (!room || you === null || (room.status !== 'lobby' && !frame)) {
    return (
      <Centered>
        <Loader2 className="size-8 animate-spin text-accent" />
        <p className="mt-3 text-sm text-muted">{tr('Подключаемся к комнате')} {code}…</p>
        {r.problem && (
          <>
            <p className="mt-3 max-w-xs text-sm font-bold text-danger">{r.problem}</p>
            <div className="mt-4 flex gap-2">
              <Button variant="secondary" onClick={r.retryNow}>{tr('Повторить')}</Button>
              <Button variant="ghost" onClick={() => navigate('/play')}>{tr('Назад')}</Button>
            </div>
          </>
        )}
      </Centered>
    );
  }

  return (
    <>
      {/* Premium room design: the host's table cloth for everyone at the table. */}
      {room.felt && <div className="ca-backdrop" data-felt={room.felt} />}
      {r.conn !== 'open' && (
        <div className="safe-top fixed inset-x-0 top-0 z-[60] flex justify-center pt-1">
          <span className="flex items-center gap-1.5 rounded-full bg-danger px-3 py-1 text-xs font-bold text-white shadow">
            <Loader2 className="size-3 animate-spin" /> {tr('Переподключение…')}
          </span>
        </div>
      )}
      {room.status === 'lobby' ? (
        <Lobby r={r} room={room} you={you} onLeave={leave} />
      ) : (
        <OnlineGame r={r} room={room} you={you} frame={frame!} onLeave={leave} />
      )}
      {you !== null && (
        <Chat
          r={r}
          you={you}
          className={room.status === 'lobby' ? 'ca-chat-top right-4 size-10!' : 'right-2 bottom-[calc(env(safe-area-inset-bottom)+219px)]'}
          toastClassName={room.status === 'lobby' ? 'bottom-[calc(env(safe-area-inset-bottom)+80px)]' : undefined}
        />
      )}
    </>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex h-dvh flex-col items-center justify-center px-8 text-center">{children}</div>;
}

// ---------------------------------------------------------------- lobby

function Lobby({ r, room, you, onLeave }: { r: OnlineRoom; room: RoomInfo; you: number; onLeave: () => void }) {
  const me = useMe();
  const info = GAME[room.game]!;
  const isHost = room.hostId === me.user.id;
  const mm = room.visibility === 'matchmaking';
  const full = room.seats.every((s) => s.kind !== 'empty');
  const humans = room.seats.filter((s) => s.kind === 'human').length;
  const [since] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const waited = Math.floor((now - since) / 1000);
  const canBots = mm ? waited >= 20 : isHost;

  const outgoing = new Set(room.swaps.filter((x) => x.from === you).map((x) => x.to));
  const incoming = room.swaps.filter((x) => x.to === you);
  const teamGroups =
    room.game === 'kozel' && room.maxPlayers === 4
      ? [0, 1].map((t) => ({ label: tr('Команда {0}', { 0: t === 0 ? 'A' : 'B' }), mine: you % 2 === t, seats: room.seats.filter((s) => s.seat % 2 === t) }))
      : null;

  const seatRow = (s: RoomInfo['seats'][number]) => (
    <Glass key={s.seat} className={cx('flex items-center gap-3 px-4 py-2.5', s.seat === you && 'ring-1 ring-accent/60')}>
      {s.kind === 'empty' ? (
        <span className="grid size-10 place-items-center rounded-full border-2 border-dashed border-line text-muted">
          <Plus className="size-4" />
        </span>
      ) : s.kind === 'bot' ? (
        <span className="grid size-10 place-items-center rounded-full bg-surface-strong text-accent">
          <Bot className="size-5" />
        </span>
      ) : (
        <Avatar name={s.name} src={s.photoUrl} size={40} frame={s.frame} premium={s.premium} />
      )}
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1 truncate font-bold">
          {s.kind === 'empty' ? (
            <span className="text-muted">{tr('Свободно')}</span>
          ) : (
            <span className={cx('truncate', s.premium && 'ca-premium-name')}>{s.seat === you ? tr('{0} (вы)', { 0: s.name }) : s.name}</span>
          )}
          {s.premium && <span className="text-xs" title={tr('Премиум')}>👑</span>}
          {s.userId && s.userId === room.hostId && <Crown className="size-3.5 text-accent" />}
        </p>
        {s.kind === 'human' && s.title && s.title !== 'none' && <TitleLabel id={s.title} className="mb-0.5 px-1.5! py-0! text-[9px]!" />}
        {s.kind === 'human' && (
          <p className="text-xs text-muted tabular-nums">
            {tr('Ур.')} {s.level ?? 1} {tr('· рейтинг')} {s.rating ?? 1000}
            {!s.connected && tr(' · не в сети')}
          </p>
        )}
        {s.kind === 'bot' && <p className="text-xs text-muted">{tr('Бот · игра без рейтинга')}</p>}
        {room.game === 'kozel' && !teamGroups && <p className="text-[11px] font-bold text-accent">{tr('Команда')} {s.seat % 2 === 0 ? 'A' : 'B'}</p>}
      </div>
      {s.seat !== you && (
        s.kind === 'human' ? (
          outgoing.has(s.seat) ? (
            <span className="text-[11px] font-bold text-muted">{tr('Запрос отправлен')}</span>
          ) : (
            <button type="button" onClick={() => { haptic.tap(); r.send({ t: 'seat', to: s.seat }); }} className="flex items-center gap-1 rounded-xl bg-surface-strong px-2.5 py-1.5 text-xs font-bold text-accent">
              <ArrowLeftRight className="size-3.5" /> {tr('Поменяться')}
            </button>
          )
        ) : (
          <button type="button" onClick={() => { haptic.tap(); r.send({ t: 'seat', to: s.seat }); }} className="flex items-center gap-1 rounded-xl bg-surface-strong px-2.5 py-1.5 text-xs font-bold text-accent">
            <ArrowLeftRight className="size-3.5" /> {tr('Сесть сюда')}
          </button>
        )
      )}
      {s.kind === 'bot' && isHost && !mm && (
        <button type="button" aria-label={tr('Убрать бота')} onClick={() => r.send({ t: 'removeBot', seat: s.seat })} className="grid size-9 place-items-center rounded-xl text-muted">
          <X className="size-4" />
        </button>
      )}
    </Glass>
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      haptic.notify('success');
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <div className="safe-top mx-auto flex min-h-dvh max-w-lg flex-col px-4 pb-8">
      <PremiumEntrance room={room} you={you} />
      <div className="flex items-center justify-between pt-3 pr-12">
        <button type="button" onClick={onLeave} className="flex items-center gap-1 rounded-full px-2 py-1 text-sm font-bold text-muted">
          <LogOut className="size-4" /> {tr('Выйти')}
        </button>
        <Badge tone="muted">{mm ? tr('Быстрая игра') : tr('Комната')}</Badge>
      </div>
      {room.felt && (
        <p className="mt-2 text-center text-xs font-bold text-[#f5c542]">
          👑 {tr('Дизайн комнаты от хозяина: {0}', { 0: tr(TABLE_SKIN_INFO[room.felt as TableSkin]?.title ?? room.felt) })}
        </p>
      )}

      <Glass strong className="mt-3 p-5 text-center">
        <p className="text-sm font-bold text-muted">
          {tr(info.title)} · {tr(info.variants.find((v) => v.id === room.variant)?.title ?? room.variant)} · {room.maxPlayers} {tr('игр. ·')} {room.turnSeconds} {tr('с/ход')}
        </p>
        {mm ? (
          <div className="mt-3">
            <Loader2 className="mx-auto size-8 animate-spin text-accent" />
            <p className="mt-2 text-lg font-extrabold">{tr('Ищем соперников…')}</p>
            <p className="text-sm text-muted tabular-nums">
              {Math.floor(waited / 60)}:{String(waited % 60).padStart(2, '0')} {tr('· за столом')} {humans} {tr('из')} {room.maxPlayers}
            </p>
          </div>
        ) : (
          <>
            <p className="mt-3 text-xs font-bold tracking-widest text-muted uppercase">{tr('Код комнаты')}</p>
            <button type="button" onClick={copy} className="mx-auto mt-1 flex items-center gap-2 font-mono text-3xl font-extrabold tracking-[0.3em] text-accent">
              {room.code}
              {copied ? <Check className="size-5" /> : <Copy className="size-5 opacity-60" />}
            </button>
            <Button
              className="mt-4"
              block
              icon={<Send className="size-4" />}
              onClick={() => shareInvite(`room_${room.code}`, tr('Сыграем в {0}? Комната {1} 🃏', { 0: info.title, 1: room.code }))}
            >
              {tr('Пригласить по ссылке')}
            </Button>
          </>
        )}
      </Glass>

      <p className="mt-5 mb-2 text-sm font-bold text-muted">{tr('Игроки')}</p>
      {incoming.map((x) => (
        <Glass key={`in-${x.from}`} strong className="mb-2 flex items-center gap-2 px-4 py-3">
          <ArrowLeftRight className="size-5 shrink-0 text-accent" />
          <p className="min-w-0 flex-1 text-sm font-bold">{tr('{0} хочет поменяться с вами местами', { 0: room.seats[x.from]?.name ?? '' })}</p>
          <Button className="h-9 px-3" onClick={() => r.send({ t: 'swapAnswer', from: x.from, accept: true })}>{tr('Да')}</Button>
          <Button variant="secondary" className="h-9 px-3" onClick={() => r.send({ t: 'swapAnswer', from: x.from, accept: false })}>{tr('Нет')}</Button>
        </Glass>
      ))}
      {teamGroups ? (
        teamGroups.map((g) => (
          <div key={g.label} className="mb-3">
            <p className={cx('mb-1.5 px-1 text-xs font-extrabold tracking-wider uppercase', g.mine ? 'text-accent' : 'text-muted')}>
              {g.label}{g.mine ? tr(' · ваша команда') : ''}
            </p>
            <div className="space-y-2">{g.seats.map(seatRow)}</div>
          </div>
        ))
      ) : (
        <div className="space-y-2">{room.seats.map(seatRow)}</div>
      )}
      <p className="mt-1 text-center text-xs text-muted">{tr('Нажмите «Сесть сюда» или «Поменяться», чтобы сменить место')}</p>

      {r.error && <p className="mt-3 text-center text-sm font-bold text-danger">{tr(r.error.message)}</p>}

      <div className="mt-4 space-y-2">
        {!full && canBots && (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" icon={<Bot className="size-4" />} onClick={() => r.send({ t: 'addBot' })}>{tr('Бот')}</Button>
            <Button variant="secondary" icon={<Users className="size-4" />} onClick={() => r.send({ t: 'fillBots' })}>{tr('Все боты')}</Button>
          </div>
        )}
        {mm && !full && !canBots && <p className="text-center text-xs text-muted">{tr('Через')} {20 - waited} {tr('с можно будет добавить ботов')}</p>}
        {!mm && (isHost ? (
          <Button block disabled={!full} icon={<Trophy className="size-5" />} onClick={() => r.send({ t: 'start' })}>
            {full ? tr('Начать игру') : tr('Ждём игроков…')}
          </Button>
        ) : (
          <p className="text-center text-sm text-muted">{tr('Игру начнёт создатель комнаты')}</p>
        ))}
        {room.seats.some((s) => s.kind === 'bot') && <p className="text-center text-xs text-muted">{tr('С ботами игра идёт без рейтинга (опыт — половина).')}</p>}
      </div>

      {!mm && <InviteFriends code={room.code} seated={room.seats.map((s) => s.userId).filter((x): x is string => !!x)} />}
    </div>
  );
}

function InviteFriends({ code, seated }: { code: string; seated: string[] }) {
  const [friends, setFriends] = useState<FriendEntry[] | null>(null);
  const [sent, setSent] = useState<Record<string, 'sending' | 'sent' | 'failed'>>({});
  useEffect(() => {
    api.friends().then((f) => setFriends(f.friends)).catch(() => setFriends([]));
  }, []);
  if (!friends?.length) return null;
  const invite = async (id: string) => {
    setSent((s) => ({ ...s, [id]: 'sending' }));
    try {
      const res = await api.inviteFriend(code, id);
      setSent((s) => ({ ...s, [id]: res.sent ? 'sent' : 'failed' }));
    } catch {
      setSent((s) => ({ ...s, [id]: 'failed' }));
    }
  };
  return (
    <>
      <p className="mt-6 mb-2 text-sm font-bold text-muted">{tr('Позвать друзей')}</p>
      <div className="space-y-2">
        {friends.map((f) => {
          const st = sent[f.id];
          const here = seated.includes(f.id);
          return (
            <Glass key={f.id} className="flex items-center gap-3 px-4 py-2">
              <Avatar name={f.firstName} src={f.photoUrl} size={34} />
              <span className="min-w-0 flex-1 truncate font-bold">{f.firstName}</span>
              {here ? (
                <span className="text-xs font-bold text-accent">{tr('за столом')}</span>
              ) : (
                <Button variant="secondary" className="h-9 px-3 text-sm" loading={st === 'sending'} disabled={st === 'sent'} icon={st === 'sent' ? <Check className="size-4" /> : <UserPlus className="size-4" />} onClick={() => invite(f.id)}>
                  {st === 'sent' ? tr('Отправлено') : st === 'failed' ? tr('Ещё раз') : tr('Позвать')}
                </Button>
              )}
            </Glass>
          );
        })}
      </div>
      {Object.values(sent).includes('failed') && (
        <p className="mt-2 text-xs text-muted">{tr('Бот не смог написать другу — он должен хотя бы раз открыть бота. Отправьте ссылку-приглашение.')}</p>
      )}
    </>
  );
}

// ---------------------------------------------------------------- the table

const ENGINE_ERRORS: Record<string, (code: string) => string> = {
  durak: (c) => durakErrorText(c as durak.DurakErrorCode),
  kozel: (c) => kozelErrorText(new K.KozelError(c as kozel.KozelErrorCode)),
  game108: (c) => g108ErrorText(new G.G108Error(c as ConstructorParameters<typeof G.G108Error>[0])),
  thousand: (c) => thousandErrorText(new T.ThousandError(c as ConstructorParameters<typeof T.ThousandError>[0])),
};

function errorFor(game: string, e: { code: string; message: string } | null): string | null {
  if (!e) return null;
  if (e.message !== 'Так нельзя') return tr(e.message);
  return ENGINE_ERRORS[game]?.(e.code) ?? e.message;
}

/** How long a finished trick/deal stays visible before the next move may be made. */
function pauseFor(game: string, prev: unknown, next: unknown): number {
  const p = prev as Record<string, unknown>;
  const n = next as Record<string, unknown>;
  if (game === 'kozel') return n.lastRound && JSON.stringify(n.lastRound) !== JSON.stringify(p.lastRound) ? 1500 : 0;
  if (game === 'thousand') return n.lastTrick && JSON.stringify(n.lastTrick) !== JSON.stringify(p.lastTrick) ? 1300 : 0;
  if (game === 'game108') return p.phase === 'playing' && n.phase !== 'playing' ? 900 : 0;
  return 0;
}

function useHold(game: string, view: unknown) {
  const prev = useRef(view);
  const [hold, setHold] = useState(false);
  useEffect(() => {
    const p = prev.current;
    prev.current = view;
    if (p === view) return;
    const ms = pauseFor(game, p, view);
    if (ms <= 0) {
      setHold(false);
      return;
    }
    setHold(true);
    const t = setTimeout(() => setHold(false), ms);
    return () => clearTimeout(t);
  }, [game, view]);
  return hold;
}

function OnlineGame({ r, room, you, frame, onLeave }: { r: OnlineRoom; room: RoomInfo; you: number; frame: GameFrame; onLeave: () => void }) {
  const me = useMe();
  const names = room.seats.map((s, i) => (i === you ? tr('Вы') : s.name || tr('Игрок {0}', { 0: i + 1 })));
  const looks = useMemo(
    () => new Map(room.seats.filter((s) => s.kind === 'human' && (s.premium || (s.frame && s.frame !== 'none'))).map((s) => [s.seat === you ? tr('Вы') : s.name, { premium: s.premium, frame: s.frame }])),
    [room.seats, you],
  );
  const humanNames = useMemo(() => new Set(room.seats.filter((s, i) => s.kind === 'human' && i !== you).map((s) => s.name)), [room.seats, you]);
  const hold = useHold(room.game, frame.view);
  const thinking = frame.awaiting.find((i) => i !== you) ?? null;
  const error = errorFor(room.game, r.error);
  const online = { nextVotes: frame.nextVotes, nextAt: frame.nextAt };
  const exitTo = '/play';

  const base = {
    thinking,
    error,
    hold,
    act: (a: unknown) => {
      r.clearError();
      r.send({ t: 'act', a });
    },
    nextDeal: () => r.send({ t: 'next' }),
    restart: () => undefined,
  };

  let table: React.ReactNode;
  switch (room.game) {
    case 'kozel':
      table = <KozelTable game={{ ...base, view: frame.view as kozel.KozelView } as TableGame<kozel.KozelView, kozel.KozelAction>} me={you} names={names} exitTo={exitTo} online={online} />;
      break;
    case 'game108':
      table = <G108Table game={{ ...base, view: frame.view as g108.G108View } as TableGame<g108.G108View, g108.G108Action>} me={you} names={names} exitTo={exitTo} online={online} />;
      break;
    case 'thousand':
      table = <ThousandTable game={{ ...base, view: frame.view as thousand.ThousandView } as TableGame<thousand.ThousandView, thousand.ThousandAction>} me={you} names={names} exitTo={exitTo} online={online} />;
      break;
    default: {
      const view = frame.view as durak.DurakView;
      const b = frame.last && frame.last.seat !== you ? bubbleFor({ type: frame.last.type } as D.DurakAction) : null;
      const game: DurakGame = {
        view,
        names,
        bubbles: b && frame.last ? { [frame.last.seat]: b } : {},
        thinking,
        error,
        attack: (card) => base.act({ type: 'attack', card }),
        defend: (attackIndex, card) => base.act({ type: 'defend', attackIndex, card }),
        transfer: (card) => base.act({ type: 'transfer', card }),
        take: () => base.act({ type: 'take' }),
        pass: () => base.act({ type: 'pass' }),
      };
      table = (
        <div className="relative mx-auto flex h-dvh max-w-lg flex-col overflow-hidden px-3">
          <div className="safe-top flex items-center justify-between pt-2 text-xs font-bold text-muted">
            <span>{tr('Дурак ·')} {room.variant === 'perevodnoy' ? tr('переводной') : tr('подкидной')}</span>
            <button type="button" onClick={onLeave} className="rounded-full px-3 py-1 text-accent">{tr('Выйти')}</button>
          </div>
          <DurakTable game={game} skin={me.settings.cardSkin} fourColor={me.settings.fourColorSuits} />
        </div>
      );
    }
  }

  return (
    <HumanNames.Provider value={humanNames}>
      <SeatLooks.Provider value={looks}>
      {table}
      <TurnClock frame={frame} you={you} names={names} />
      <Emotes r={r} names={names} />
      <Results r={r} room={room} you={you} onLeave={onLeave} sheet={sheetFor(room.game, frame.view, you, names)} />
      </SeatLooks.Provider>
    </HumanNames.Provider>
  );
}

function TurnClock({ frame, you, names }: { frame: GameFrame; you: number; names: string[] }) {
  const [now, setNow] = useState(Date.now());
  const warned = useRef<number | null>(null);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const mine = frame.awaiting.includes(you);
  const left = frame.deadline ? Math.max(0, Math.ceil((frame.deadline - now) / 1000)) : null;
  useEffect(() => {
    if (mine && left !== null && left <= 5 && warned.current !== frame.deadline) {
      warned.current = frame.deadline;
      haptic.notify('warning');
    }
  }, [mine, left, frame.deadline]);
  if (left === null) return null;
  const who = mine ? tr('Ваш ход') : names[frame.awaiting[0] ?? 0];
  return (
    <div className="pointer-events-none fixed top-[calc(env(safe-area-inset-top)+30px)] left-3 z-40 flex">
      <span className={cx('rounded-full px-3 py-0.5 text-xs font-extrabold tabular-nums shadow', left <= 5 ? 'bg-danger text-white' : mine ? 'bg-accent text-on-accent' : 'bg-surface-strong text-ink ring-1 ring-line')}>
        {who} · {left} {tr('с')}
      </span>
    </div>
  );
}

function Emotes({ r, names }: { r: OnlineRoom; names: string[] }) {
  const [open, setOpen] = useState(false);
  const me = useMe();
  const premium = premiumOf(me);
  const [hint, setHint] = useState(false);
  const list = Object.entries(r.emotes);
  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+58px)] z-40 flex flex-col items-center gap-1">
        <AnimatePresence>
          {list.map(([seat, x]) => (
            <motion.span key={`${seat}-${x.id}`} initial={{ opacity: 0, y: -8, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }} className="rounded-full bg-surface-strong px-3 py-1 text-sm font-bold shadow ring-1 ring-line">
              {names[Number(seat)]} <span className="text-lg">{isSoundEmote(x.e) ? `${SOUND_EMOTE_INFO[x.e].icon} 🔊` : x.e}</span>
            </motion.span>
          ))}
        </AnimatePresence>
      </div>
      <div className="fixed right-2 bottom-[calc(env(safe-area-inset-bottom)+175px)] z-40 flex flex-col items-end gap-1">
        <AnimatePresence>
          {open && (
            <motion.div initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }} className="glass-strong flex max-h-[52dvh] gap-1 rounded-2xl p-1">
              {[EMOTES_FREE, EMOTES_PREMIUM, [...SOUND_EMOTES_FREE, ...SOUND_EMOTES_PREMIUM]].map((set, col) => (
                <div key={col} className={cx('flex flex-col gap-1 overflow-y-auto', col === 1 && 'rounded-xl bg-[#f5c542]/10 ring-1 ring-[#f5c542]/30', col === 2 && 'rounded-xl bg-accent/10 ring-1 ring-accent/30')}>
                  {(set as readonly string[]).map((e) => {
                    const locked = !premium && (col === 1 || (SOUND_EMOTES_PREMIUM as readonly string[]).includes(e));
                    const label = isSoundEmote(e) ? tr(SOUND_EMOTE_INFO[e].title) : e;
                    return (
                      <button
                        key={e}
                        type="button"
                        aria-label={locked ? tr('Премиум-реакция {0}', { 0: label }) : label}
                        title={label}
                        className={cx('relative grid size-9 place-items-center rounded-xl text-xl active:scale-90', locked && 'opacity-40 grayscale')}
                        onClick={() => {
                          if (locked) {
                            haptic.notify('error');
                            setHint(true);
                            setTimeout(() => setHint(false), 2200);
                            return;
                          }
                          r.send({ t: 'emote', e });
                          setOpen(false);
                        }}
                      >
                        {isSoundEmote(e) ? SOUND_EMOTE_INFO[e].icon : e}
                        {isSoundEmote(e) && <span className="absolute -right-0.5 -bottom-0.5 text-[9px]">🔊</span>}
                      </button>
                    );
                  })}
                </div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
        {hint && <span className="rounded-full bg-[#f5c542] px-3 py-1 text-xs font-bold text-[#2a1d05] shadow">👑 {tr('Эти реакции — с Премиумом')}</span>}
        <button type="button" aria-label={tr('Эмоции')} onClick={() => setOpen((v) => !v)} className="glass grid size-9 place-items-center rounded-full text-muted">
          <Smile className="size-5" />
        </button>
      </div>
    </>
  );
}

/** Lobby: the Premium animation when a Premium player sits down (and for yourself when you come in). */
function PremiumEntrance({ room, you }: { room: RoomInfo; you: number }) {
  const seen = useRef<Set<string> | null>(null);
  const [show, setShow] = useState<string | null>(null);
  const done = useCallback(() => setShow(null), []);
  useEffect(() => {
    const humans = room.seats.filter((s) => s.kind === 'human' && s.userId);
    if (!seen.current) {
      seen.current = new Set(humans.map((s) => s.userId!));
      const mine = room.seats[you];
      if (mine?.premium) setShow(mine.name);
      return;
    }
    for (const s of humans) {
      if (seen.current.has(s.userId!)) continue;
      seen.current.add(s.userId!);
      if (s.premium) {
        setShow(s.name);
        sfx.success();
      }
    }
  }, [room.seats, you]);
  return <PremiumBurst show={show !== null} title={show ?? ''} subtitle={tr('Премиум-игрок за столом')} onDone={done} />;
}

const RESULT_LABEL: Record<PlayerResult['result'], string> = { win: tr('победа'), loss: tr('поражение'), draw: tr('ничья'), abandoned: tr('вышел') };

function Results({ r, room, you, onLeave, sheet }: { r: OnlineRoom; room: RoomInfo; you: number; onLeave: () => void; sheet: Sheet | null }) {
  const me = useMe();
  const { refresh } = useSession();
  const results = r.results;
  const mine = results?.find((x) => x.seat === you) ?? null;
  const [show, setShow] = useState(false);
  // The game paid XP and CardCoin on the server: pick up the new balance and level.
  useEffect(() => {
    if (results) refresh().catch(() => undefined);
  }, [results, refresh]);
  useEffect(() => {
    if (!results) return setShow(false);
    // Let the last move land on the table first.
    const t = setTimeout(() => setShow(true), 1200);
    return () => clearTimeout(t);
  }, [results]);
  useEffect(() => {
    if (!show || !mine) return;
    if (mine.result === 'win') {
      haptic.notify('success');
      sfx.success();
    } else haptic.notify(mine.result === 'draw' ? 'warning' : 'error');
  }, [show, mine]);
  const canRematch = room.visibility === 'matchmaking' || room.hostId === me.user.id;
  // Another player's special victory animation is shown to the whole table (plain confetti is not).
  const winnerSeat = (results ?? []).find((x) => x.result === 'win' && !x.isBot && x.seat !== mine?.seat);
  const otherWinRaw = winnerSeat ? room.seats[winnerSeat.seat]?.win : undefined;
  const otherWin = otherWinRaw && otherWinRaw !== 'win-confetti' && otherWinRaw !== 'none' ? otherWinRaw : undefined;
  const sorted = (results ?? []).slice().sort((a, b) => a.place - b.place || a.seat - b.seat);
  const title = !mine ? tr('Игра окончена') : mine.result === 'win' ? tr('Победа!') : mine.result === 'draw' ? tr('Ничья') : room.game === 'durak' ? tr('Вы — дурак 🃏') : tr('Поражение');

  return (
    <ResultModal
      open={show && !!results}
      celebrate={mine?.result === 'win' || !!otherWin}
      effect={mine?.result === 'win' ? undefined : otherWin}
      icon={<Trophy className="size-7" />}
      title={title}
      subtitle={room.rated ? tr('Рейтинговая игра') : tr('Игра без рейтинга')}
      primary={canRematch ? { label: tr('Реванш'), onClick: () => r.send({ t: 'rematch' }), icon: <RotateCcw className="size-4" /> } : { label: tr('Выйти'), onClick: onLeave, icon: <LogOut className="size-4" /> }}
      secondary={canRematch ? { label: tr('Выйти'), onClick: onLeave, icon: <LogOut className="size-4" /> } : undefined}
    >
      <div className="mt-4 space-y-1 text-left text-sm">
        {sorted.map((x) => {
          const delta = x.ratingBefore !== null && x.ratingAfter !== null ? x.ratingAfter - x.ratingBefore : null;
          return (
            <div key={x.seat} className={cx('flex items-center gap-2 rounded-xl px-3 py-1.5 tabular-nums', x.seat === you ? 'bg-accent/15 font-bold' : 'bg-surface')}>
              <span className="w-4 text-muted">{x.place}</span>
              <span className="min-w-0 flex-1 truncate">
                {x.seat === you ? tr('Вы') : x.name}
                {x.isBot && <Bot className="ml-1 inline size-3 text-muted" />}
              </span>
              <span className={cx('text-xs', x.result === 'win' ? 'text-accent' : x.result === 'loss' || x.result === 'abandoned' ? 'text-danger' : 'text-muted')}>
                {room.game === 'durak' && x.result === 'loss' ? tr('дурак') : RESULT_LABEL[x.result]}
              </span>
              {x.score !== null && <span className="w-10 text-right">{x.score}</span>}
              {delta !== null && room.rated && <span className={cx('w-10 text-right text-xs', delta >= 0 ? 'text-accent' : 'text-danger')}>{delta >= 0 ? `+${delta}` : delta}</span>}
            </div>
          );
        })}
      </div>
      {mine && mine.xpGained !== null && (
        <p className="mt-3 text-sm font-bold text-accent">+{mine.xpGained} XP{mine.ratingAfter !== null && room.rated ? tr(' · рейтинг {0}', { 0: mine.ratingAfter }) : ''}</p>
      )}
      {mine?.unlocked.map((a) => (
        <p key={a.id} className="mt-1 text-sm font-bold">🏆 {tr(a.title)} <span className="text-accent">+{a.xp} XP</span></p>
      ))}
      {sheet && <ScoreSheet sheet={sheet} />}
      {!canRematch && <p className="mt-2 text-xs text-muted">{tr('Реванш может предложить создатель комнаты')}</p>}
    </ResultModal>
  );
}
