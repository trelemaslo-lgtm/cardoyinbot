import { Lock, Plus, Timer } from 'lucide-react';
import { GAMES, type GameType } from '@card-arena/shared-types';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Button, Glass, PageHeader, PhaseNotice, SectionTitle, Segmented, Toggle } from '../components/ui';
import { cx } from '../components/ui';
import { haptic } from '../lib/telegram';

const TIMERS = ['15', '30', '60'] as const;

export function CreateRoomPage() {
  const [params] = useSearchParams();
  const [game, setGame] = useState<GameType>(GAMES.find((g) => g.id === params.get('game'))?.id ?? 'durak');
  const info = GAMES.find((g) => g.id === game)!;
  const [variant, setVariant] = useState(info.variants[0]!.id);
  const [players, setPlayers] = useState(info.minPlayers === info.maxPlayers ? info.minPlayers : Math.min(4, info.maxPlayers));
  const [timer, setTimer] = useState<(typeof TIMERS)[number]>('30');
  const [isPrivate, setPrivate] = useState(true);

  const playerOptions = useMemo(() => {
    const out: number[] = [];
    for (let n = info.minPlayers; n <= info.maxPlayers; n++) out.push(n);
    return out;
  }, [info]);

  const pickGame = (id: GameType) => {
    const g = GAMES.find((x) => x.id === id)!;
    setGame(id);
    setVariant(g.variants[0]!.id);
    setPlayers(g.minPlayers === g.maxPlayers ? g.minPlayers : Math.min(Math.max(players, g.minPlayers), g.maxPlayers));
  };

  return (
    <div>
      <PageHeader title="Новая комната" subtitle="Настройте стол и пригласите друзей" />

      <SectionTitle>Игра</SectionTitle>
      <div className="grid grid-cols-4 gap-2">
        {GAMES.map((g) => (
          <button key={g.id} type="button" onClick={() => { haptic.tap(); pickGame(g.id); }}
            className={cx('rounded-2xl py-3 text-sm font-bold transition-all', g.id === game ? 'glass-strong text-accent outline-2 outline-solid outline-accent' : 'glass')} aria-pressed={g.id === game}>
            {g.title}
          </button>
        ))}
      </div>

      {info.variants.length > 1 && (
        <>
          <SectionTitle>Вариант</SectionTitle>
          <Segmented value={variant} onChange={setVariant} options={info.variants.map((v) => ({ value: v.id, label: v.title }))} />
        </>
      )}

      <SectionTitle>Игроки</SectionTitle>
      <div className="flex gap-2">
        {playerOptions.map((n) => (
          <button key={n} type="button" onClick={() => { haptic.tap(); setPlayers(n); }}
            className={cx('h-12 flex-1 rounded-2xl text-lg font-extrabold tabular-nums transition-all', n === players ? 'bg-accent-gradient text-on-accent' : 'glass text-muted')} aria-pressed={n === players}>
            {n}
          </button>
        ))}
      </div>

      <SectionTitle right={<Timer className="size-4 text-muted" />}>Время на ход, сек</SectionTitle>
      <Segmented value={timer} onChange={setTimer} options={TIMERS.map((t) => ({ value: t, label: t }))} />

      <Glass className="mt-5 overflow-hidden">
        <Toggle checked={isPrivate} onChange={setPrivate} icon={<Lock className="size-4" />} label="Приватная комната" description="Вход только по коду или ссылке-приглашению" />
      </Glass>

      <Button className="mt-6" block locked icon={<Plus className="size-5" />}>Создать комнату</Button>
      <div className="mt-3">
        <PhaseNotice phase={2}>
          Создание комнат, коды и ссылки-приглашения включаются в фазе 2 — когда заработает игровой сервер. Настройки выше станут параметрами комнаты.
        </PhaseNotice>
      </div>
    </div>
  );
}
