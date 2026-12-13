import { Plus, Timer } from 'lucide-react';
import { GAMES, type GameType } from '@card-arena/shared-types';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Button, Glass, PageHeader, SectionTitle, Segmented, Toggle } from '../components/ui';
import { cx } from '../components/ui';
import { api, errorText } from '../lib/api';
import { haptic } from '../lib/telegram';
import { tr } from '../i18n';

const TIMERS = ['15', '30', '60'] as const;

export function CreateRoomPage() {
  const [params] = useSearchParams();
  const [game, setGame] = useState<GameType>(GAMES.find((g) => g.id === params.get('game'))?.id ?? 'durak');
  const info = GAMES.find((g) => g.id === game)!;
  const [variant, setVariant] = useState(info.variants[0]!.id);
  const [players, setPlayers] = useState(info.playerCounts.includes(4) ? 4 : info.playerCounts[info.playerCounts.length - 1]!);
  const [timer, setTimer] = useState<(typeof TIMERS)[number]>('30');
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Game-specific rules (same options as in the vs-bot setup).
  const [firstBout6, setFirstBout6] = useState(false);
  const [neighbors, setNeighbors] = useState(false);
  const [resetHalf, setResetHalf] = useState(false);
  const [step10, setStep10] = useState(false);
  const [barrel, setBarrel] = useState(true);
  const [bolts, setBolts] = useState(true);
  const [dump, setDump] = useState(false);

  const rules = (): Record<string, unknown> => {
    if (game === 'durak') return { firstBoutLimit: firstBout6 ? 6 : 5, throwIn: neighbors ? 'neighbors' : 'all' };
    if (game === 'game108') return { exactReset: resetHalf ? 'half' : 'zero' };
    if (game === 'thousand') return { bidStep: step10 ? 10 : 5, barrel, bolts, dump555: dump };
    return {};
  };

  const create = async () => {
    setBusy(true);
    setErr(null);
    try {
      const { code } = await api.createRoom({ game, variant, maxPlayers: players, turnSeconds: Number(timer) as 15 | 30 | 60, rules: rules() });
      navigate(`/room/${code}`, { replace: true });
    } catch (e) {
      setErr(errorText(e, tr('Не получилось создать комнату')));
      setBusy(false);
    }
  };

  const playerOptions = useMemo(() => {
    return info.playerCounts;
  }, [info]);

  const pickGame = (id: GameType) => {
    const g = GAMES.find((x) => x.id === id)!;
    setGame(id);
    setVariant(g.variants[0]!.id);
    setPlayers(g.playerCounts.includes(players) ? players : g.playerCounts.includes(4) ? 4 : g.playerCounts[g.playerCounts.length - 1]!);
  };

  return (
    <div>
      <PageHeader title={tr('Новая комната')} subtitle={tr('Настройте стол и пригласите друзей')} />

      <SectionTitle>{tr('Игра')}</SectionTitle>
      <div className="grid grid-cols-4 gap-2">
        {GAMES.map((g) => (
          <button key={g.id} type="button" onClick={() => { haptic.tap(); pickGame(g.id); }}
            className={cx('rounded-2xl py-3 text-sm font-bold transition-all', g.id === game ? 'glass-strong text-accent outline-2 outline-solid outline-accent' : 'glass')} aria-pressed={g.id === game}>
            {tr(g.title)}
          </button>
        ))}
      </div>

      {info.variants.length > 1 && (
        <>
          <SectionTitle>{tr('Вариант')}</SectionTitle>
          <Segmented value={variant} onChange={setVariant} options={info.variants.map((v) => ({ value: v.id, label: tr(v.title) }))} />
        </>
      )}

      <SectionTitle>{tr('Игроки')}</SectionTitle>
      <div className="flex gap-2">
        {playerOptions.map((n) => (
          <button key={n} type="button" onClick={() => { haptic.tap(); setPlayers(n); }}
            className={cx('h-12 flex-1 rounded-2xl text-lg font-extrabold tabular-nums transition-all', n === players ? 'bg-accent-gradient text-on-accent' : 'glass text-muted')} aria-pressed={n === players}>
            {n}
          </button>
        ))}
      </div>

      <SectionTitle right={<Timer className="size-4 text-muted" />}>{tr('Время на ход, сек')}</SectionTitle>
      <Segmented value={timer} onChange={setTimer} options={TIMERS.map((t) => ({ value: t, label: t }))} />

      {game !== 'kozel' && <SectionTitle>{tr('Правила')}</SectionTitle>}
      {game === 'durak' && (
        <Glass className="divide-y divide-line overflow-hidden">
          <Toggle checked={firstBout6} onChange={setFirstBout6} label={tr('Первый отбой — 6 карт')} description={tr('Иначе в первом отбое не больше 5 карт')} />
          <Toggle checked={neighbors} onChange={setNeighbors} label={tr('Подкидывают только соседи')} description={tr('Иначе подкидывают все игроки')} />
        </Glass>
      )}
      {game === 'game108' && (
        <Glass className="overflow-hidden">
          <Toggle checked={resetHalf} onChange={setResetHalf} label={tr('Ровно 108 → половина')} description={tr('Иначе счёт обнуляется')} />
        </Glass>
      )}
      {game === 'thousand' && (
        <Glass className="divide-y divide-line overflow-hidden">
          <Toggle checked={step10} onChange={setStep10} label={tr('Шаг торговли 10')} description={tr('Иначе шаг 5')} />
          <Toggle checked={barrel} onChange={setBarrel} label={tr('Бочка (880)')} />
          <Toggle checked={bolts} onChange={setBolts} label={tr('Болты')} description={tr('Три болта — минус 120')} />
          <Toggle checked={dump} onChange={setDump} label={tr('Самосвал 555')} description={tr('Ровно 555 → 0')} />
        </Glass>
      )}

      <p className="mt-5 text-center text-xs text-muted">{tr('Комната приватная: вход по коду или ссылке-приглашению. Пустые места можно занять ботами (тогда без рейтинга).')}</p>
      <Button className="mt-3" block loading={busy} icon={<Plus className="size-5" />} onClick={create}>{tr('Создать комнату')}</Button>
      {err && <p className="mt-3 text-center text-sm font-bold text-danger">{err}</p>}
    </div>
  );
}
