import { BOT_PATH } from '../game/cards';
import { Bot, Hash, Send, Shuffle, Swords } from 'lucide-react';
import { GAMES, type GameType } from '@card-arena/shared-types';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Badge, Button, Glass, PageHeader, PhaseNotice, SectionTitle } from '../components/ui';
import { haptic, shareInvite } from '../lib/telegram';
import { useMe } from '../state/session';
import { cx } from '../components/ui';

export function PlayOnlinePage() {
  const me = useMe();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initialGame = GAMES.find((g) => g.id === params.get('game'))?.id ?? 'durak';
  const [game, setGame] = useState<GameType>(initialGame);
  const invitedCode = /^[A-Z0-9]{6}$/.test(params.get('code') ?? '') ? params.get('code')! : null;
  const [code, setCode] = useState(invitedCode ?? '');
  const selected = GAMES.find((g) => g.id === game)!;

  return (
    <div>
      <PageHeader title="Играть онлайн" subtitle="Случайные соперники или комната по коду" />

      {invitedCode && (
        <Glass strong className="mb-4 flex items-center gap-3 p-4">
          <span className="grid size-11 place-items-center rounded-2xl bg-accent/15 text-accent"><Hash className="size-5" /></span>
          <div className="flex-1">
            <p className="font-bold">Вас пригласили в комнату</p>
            <p className="font-mono text-lg tracking-[0.3em] text-accent">{invitedCode}</p>
          </div>
        </Glass>
      )}

      <SectionTitle>Игра</SectionTitle>
      <div className="grid grid-cols-2 gap-2">
        {GAMES.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => { haptic.tap(); setGame(g.id); }}
            className={cx('rounded-2xl px-4 py-3 text-left transition-all', g.id === game ? 'glass-strong outline-2 outline-solid outline-accent' : 'glass')}
            aria-pressed={g.id === game}
          >
            <span className="block font-bold">{g.title}</span>
            <span className="block text-xs text-muted">{g.minPlayers === g.maxPlayers ? g.minPlayers : `${g.minPlayers}–${g.maxPlayers}`} игрока</span>
          </button>
        ))}
      </div>

      <Glass strong className="mt-5 p-5">
        <div className="flex items-center gap-3">
          <span className="bg-accent-gradient grid size-11 place-items-center rounded-2xl text-on-accent"><Bot className="size-5" /></span>
          <div className="flex-1">
            <p className="font-bold">Игра с ботами · {selected.title}</p>
            <p className="text-xs text-muted">{game === 'kozel' ? 'Вы с ботом-партнёром против двух ботов' : 'Боты-соперники, две сложности'}</p>
          </div>
        </div>
        <Button className="mt-4" block icon={<Bot className="size-5" />} onClick={() => navigate(BOT_PATH[game] ?? '/bot')}>
          Играть с ботами
        </Button>
      </Glass>

      <Glass className="mt-3 p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl bg-accent/12 text-accent"><Shuffle className="size-5" /></span>
          <div className="flex-1">
            <p className="font-bold">Быстрая игра · {selected.title}</p>
            <p className="text-xs text-muted">Подбор соперников по рейтингу</p>
          </div>
          <Badge tone="muted">Фаза {selected.phase}</Badge>
        </div>
        <Button className="mt-4" block locked icon={<Swords className="size-5" />}>Найти соперников</Button>
      </Glass>

      <Glass className="mt-3 p-5">
        <p className="mb-3 font-bold">Войти по коду комнаты</p>
        <div className="flex gap-2">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
            placeholder="ABC123"
            inputMode="text"
            autoCapitalize="characters"
            maxLength={6}
            aria-label="Код комнаты"
            className="glass h-12 min-w-0 flex-1 rounded-2xl px-4 font-mono text-lg tracking-[0.3em] text-ink placeholder:text-muted/50 outline-none focus:ring-2 focus:ring-accent"
          />
          <Button locked className="px-4">Войти</Button>
        </div>
      </Glass>

      <div className="mt-4">
        <PhaseNotice phase={2}>
          Матчмейкинг и комнаты работают на Cloudflare Durable Objects с WebSocket — подключаются в фазе 2 вместе с движком «Дурака».
        </PhaseNotice>
      </div>

      <Button
        variant="ghost"
        block
        className="mt-3"
        icon={<Send className="size-4" />}
        onClick={() => shareInvite(`ref_${me.user.telegramId}`, 'Сыграем в CARD ARENA? 🃏')}
      >
        Позвать друга в CARD ARENA
      </Button>
    </div>
  );
}
