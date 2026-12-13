import { BOT_PATH } from '../game/cards';
import { Bot, Hash, Plus, RotateCcw, Send, Shuffle, Swords } from 'lucide-react';
import { GAMES, type GameType, type RoomInfo } from '@card-arena/shared-types';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Button, Glass, PageHeader, SectionTitle } from '../components/ui';
import { api, ApiRequestError, errorText } from '../lib/api';
import { haptic, shareInvite } from '../lib/telegram';
import { LAST_ROOM_KEY } from './Room';
import { useMe } from '../state/session';
import { cx } from '../components/ui';
import { tr } from '../i18n';

export function PlayOnlinePage() {
  const me = useMe();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initialGame = GAMES.find((g) => g.id === params.get('game'))?.id ?? 'durak';
  const [game, setGame] = useState<GameType>(initialGame);
  const invitedCode = /^[A-Z0-9]{6}$/.test(params.get('code') ?? '') ? params.get('code')! : null;
  const [code, setCode] = useState(invitedCode ?? '');
  const selected = GAMES.find((g) => g.id === game)!;
  const counts = selected.playerCounts;
  const [players, setPlayers] = useState(2);
  const n = counts.includes(players) ? players : counts[0]!;
  const [busy, setBusy] = useState<'match' | 'join' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [resume, setResume] = useState<RoomInfo | null>(null);

  useEffect(() => {
    let last: string | null = null;
    try {
      last = localStorage.getItem(LAST_ROOM_KEY);
    } catch {
      /* ignore */
    }
    if (!last) return;
    api.room(last).then((r) => {
      if (r.status !== 'finished' && r.seats.some((s) => s.userId === me.user.id)) setResume(r);
    }).catch(() => undefined);
  }, [me.user.id]);

  const quick = async () => {
    setBusy('match');
    setErr(null);
    try {
      const { code: c } = await api.quickMatch({ game, variant: selected.variants[0]!.id, maxPlayers: n, turnSeconds: 30 });
      navigate(`/room/${c}`);
    } catch (e) {
      setErr(errorText(e, tr('Не получилось начать поиск')));
      setBusy(null);
    }
  };

  const join = async () => {
    if (!/^[A-Z0-9]{6}$/.test(code)) return setErr(tr('Код — 6 символов'));
    setBusy('join');
    setErr(null);
    try {
      const r = await api.room(code);
      if (r.status !== 'lobby' && !r.seats.some((s) => s.userId === me.user.id)) {
        setErr(r.status === 'playing' ? tr('В этой комнате уже идёт игра') : tr('Игра в этой комнате закончилась'));
        setBusy(null);
        return;
      }
      navigate(`/room/${code}`);
    } catch (e) {
      setErr(e instanceof ApiRequestError && e.status === 404 ? tr('Комната не найдена') : errorText(e));
      setBusy(null);
    }
  };

  return (
    <div>
      <PageHeader title={tr('Играть онлайн')} subtitle={tr('Случайные соперники или комната по коду')} />

      {invitedCode && (
        <Glass strong className="mb-4 flex items-center gap-3 p-4">
          <span className="grid size-11 place-items-center rounded-2xl bg-accent/15 text-accent"><Hash className="size-5" /></span>
          <div className="flex-1">
            <p className="font-bold">{tr('Вас пригласили в комнату')}</p>
            <p className="font-mono text-lg tracking-[0.3em] text-accent">{invitedCode}</p>
          </div>
        </Glass>
      )}

      {resume && (
        <Glass strong className="mb-4 flex items-center gap-3 p-4">
          <span className="grid size-11 place-items-center rounded-2xl bg-accent/15 text-accent"><RotateCcw className="size-5" /></span>
          <div className="flex-1">
            <p className="font-bold">{resume.status === 'playing' ? tr('Ваша игра продолжается') : tr('Вы в комнате')}</p>
            <p className="font-mono text-sm tracking-[0.2em] text-muted">{resume.code}</p>
          </div>
          <Button className="h-10 px-4" onClick={() => navigate(`/room/${resume.code}`)}>{tr('Вернуться')}</Button>
        </Glass>
      )}

      <SectionTitle>{tr('Игра')}</SectionTitle>
      <div className="grid grid-cols-2 gap-2">
        {GAMES.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => { haptic.tap(); setGame(g.id); }}
            className={cx('rounded-2xl px-4 py-3 text-left transition-all', g.id === game ? 'glass-strong outline-2 outline-solid outline-accent' : 'glass')}
            aria-pressed={g.id === game}
          >
            <span className="block font-bold">{tr(g.title)}</span>
            <span className="block text-xs text-muted">{g.minPlayers === g.maxPlayers ? g.minPlayers : `${g.minPlayers}–${g.maxPlayers}`} {tr('игрока')}</span>
          </button>
        ))}
      </div>

      <Glass strong className="mt-5 p-5">
        <div className="flex items-center gap-3">
          <span className="bg-accent-gradient grid size-11 place-items-center rounded-2xl text-on-accent"><Bot className="size-5" /></span>
          <div className="flex-1">
            <p className="font-bold">{tr('Игра с ботами ·')} {tr(selected.title)}</p>
            <p className="text-xs text-muted">{game === 'kozel' ? tr('Вы с ботом-партнёром против двух ботов') : tr('Боты-соперники, две сложности')}</p>
          </div>
        </div>
        <Button className="mt-4" block icon={<Bot className="size-5" />} onClick={() => navigate(BOT_PATH[game] ?? '/bot')}>
          {tr('Играть с ботами')}
        </Button>
      </Glass>

      <Glass className="mt-3 p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl bg-accent/12 text-accent"><Shuffle className="size-5" /></span>
          <div className="flex-1">
            <p className="font-bold">{tr('Быстрая игра ·')} {tr(selected.title)}</p>
            <p className="text-xs text-muted">{tr('Случайные живые соперники · рейтинговая игра')}</p>
          </div>
        </div>
        {counts.length > 1 && (
          <div className="mt-4 flex gap-2">
            {counts.map((k) => (
              <button key={k} type="button" onClick={() => { haptic.tap(); setPlayers(k); }}
                className={cx('h-10 flex-1 rounded-xl text-sm font-extrabold tabular-nums transition-all', k === n ? 'bg-accent-gradient text-on-accent' : 'glass text-muted')} aria-pressed={k === n}>
                {k}
              </button>
            ))}
          </div>
        )}
        <Button className="mt-3" block loading={busy === 'match'} icon={<Swords className="size-5" />} onClick={quick}>{tr('Найти соперников')}</Button>
        <p className="mt-2 text-center text-[11px] text-muted">{tr('Если никого нет — через 20 с можно позвать ботов (без рейтинга)')}</p>
      </Glass>

      <Button variant="secondary" block className="mt-3" icon={<Plus className="size-5" />} onClick={() => navigate(`/create?game=${game}`)}>
        {tr('Создать комнату для друзей')}
      </Button>

      <Glass className="mt-3 p-5">
        <p className="mb-3 font-bold">{tr('Войти по коду комнаты')}</p>
        <div className="flex gap-2">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
            placeholder="ABC123"
            inputMode="text"
            autoCapitalize="characters"
            maxLength={6}
            aria-label={tr('Код комнаты')}
            className="glass h-12 min-w-0 flex-1 rounded-2xl px-4 font-mono text-lg tracking-[0.3em] text-ink placeholder:text-muted/50 outline-none focus:ring-2 focus:ring-accent"
          />
          <Button className="px-4" loading={busy === 'join'} disabled={code.length !== 6} onClick={join}>{tr('Войти')}</Button>
        </div>
      </Glass>
      {err && <p className="mt-3 text-center text-sm font-bold text-danger">{err}</p>}

      <Button
        variant="ghost"
        block
        className="mt-3"
        icon={<Send className="size-4" />}
        onClick={() => shareInvite(`ref_${me.user.telegramId}`, tr('Сыграем в CARD ARENA? 🃏'))}
      >
        {tr('Позвать друга в CARD ARENA')}
      </Button>
    </div>
  );
}
