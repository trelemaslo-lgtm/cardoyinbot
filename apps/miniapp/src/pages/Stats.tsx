import { BarChart3, Crown, Flame, Lock, Swords, Users } from 'lucide-react';
import { motion } from 'framer-motion';
import { GAMES, type DetailedStats } from '@card-arena/shared-types';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Avatar } from '../components/Avatar';
import { Button, cx, Glass, PageHeader, SectionTitle, Skeleton } from '../components/ui';
import { api, errorText } from '../lib/api';
import { premiumOf } from '../lib/cosmetics';
import { useMe } from '../state/session';
import { tr } from '../i18n';

const pct = (w: number, n: number) => (n > 0 ? Math.round((w / n) * 100) : 0);
const gameTitle = (id: string) => tr(GAMES.find((g) => g.id === id)?.title ?? id);

/** Rating over the last games, oldest on the left. */
function RatingLine({ points }: { points: number[] }) {
  if (points.length < 2) return <p className="py-6 text-center text-xs text-muted">{tr('Нужно хотя бы 2 рейтинговые игры')}</p>;
  const W = 300, H = 90, min = Math.min(...points) - 5, max = Math.max(...points) + 5;
  const xy = points.map((p, i) => [(i / (points.length - 1)) * W, H - ((p - min) / (max - min)) * H] as const);
  const d = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  const up = points[points.length - 1]! >= points[0]!;
  return (
    <svg viewBox={`0 0 ${W} ${H + 4}`} className="h-24 w-full overflow-visible" aria-label={tr('График рейтинга')}>
      <defs>
        <linearGradient id="rl" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--ca-accent)" stopOpacity={0.35} />
          <stop offset="1" stopColor="var(--ca-accent)" stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${d}L${W} ${H + 4}L0 ${H + 4}Z`} fill="url(#rl)" />
      <motion.path d={d} fill="none" stroke="var(--ca-accent)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: 'easeOut' }} />
      <circle cx={xy[xy.length - 1]![0]} cy={xy[xy.length - 1]![1]} r={4} fill={up ? 'var(--ca-success)' : 'var(--ca-danger)'} />
    </svg>
  );
}

function Locked() {
  return (
    <div className="relative">
      <div className="pointer-events-none space-y-3 opacity-40 blur-[3px] select-none" aria-hidden>
        <div className="grid grid-cols-3 gap-3">{[61, 54, 58].map((v, i) => <Glass key={i} className="p-3 text-center"><p className="text-xl font-extrabold">{v}%</p><p className="text-xs">···</p></Glass>)}</div>
        <Glass className="h-32" />
        <Glass className="h-40" />
      </div>
      <Glass strong className="ca-premium-card absolute inset-x-2 top-10 p-5 text-center">
        <Lock className="mx-auto size-7 text-[#f5c542]" />
        <p className="ca-premium-name mt-2 text-xl font-black">{tr('Статистика — с Премиумом')}</p>
        <p className="mt-1 text-sm text-[#fff7e0]/80">{tr('Процент побед по периодам, график рейтинга, форма в последних играх и ваши частые соперники.')}</p>
        <Link to="/shop"><Button className="mt-4" block icon={<Crown className="size-5" />}>{tr('Открыть Премиум')}</Button></Link>
      </Glass>
    </div>
  );
}

export function StatsPage() {
  const me = useMe();
  const premium = premiumOf(me);
  const [data, setData] = useState<DetailedStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [game, setGame] = useState<string | null>(null);
  useEffect(() => {
    if (premium) api.detailedStats().then(setData).catch((e) => setError(errorText(e)));
  }, [premium]);

  const games = data?.games.filter((g) => g.played > 0) ?? [];
  const sel = game ?? games[0]?.gameType ?? null;
  const ratingPoints = useMemo(
    () => (data?.recent ?? []).filter((r) => r.gameType === sel && r.rated && r.ratingAfter != null).map((r) => r.ratingAfter!).reverse(),
    [data, sel],
  );

  return (
    <div>
      <PageHeader title={tr('Статистика')} subtitle={tr('Только онлайн-партии, записанные сервером')} />
      {!premium ? <Locked /> : error ? (
        <p role="alert" className="rounded-2xl bg-danger/15 px-4 py-2.5 text-sm font-semibold text-danger">{error}</p>
      ) : !data ? (
        <div className="space-y-3"><Skeleton className="h-20" /><Skeleton className="h-32" /><Skeleton className="h-40" /></div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            {(['week', 'month', 'all'] as const).map((k, i) => (
              <Glass key={k} className="ca-rise p-3 text-center" style={{ ['--i' as string]: i }}>
                <p className="text-2xl font-black text-accent tabular-nums">{pct(data.periods[k].wins, data.periods[k].played)}%</p>
                <p className="text-[11px] font-bold">{k === 'week' ? tr('7 дней') : k === 'month' ? tr('30 дней') : tr('Всё время')}</p>
                <p className="text-[11px] text-muted tabular-nums">{data.periods[k].wins} / {data.periods[k].played}</p>
              </Glass>
            ))}
          </div>

          <SectionTitle right={<Flame className="size-4 text-muted" />}>{tr('Форма: последние игры')}</SectionTitle>
          <Glass className="p-4">
            {data.recent.length === 0 ? <p className="text-sm text-muted">{tr('Сыграйте онлайн-партию — здесь появится ваша форма.')}</p> : (
              <div className="flex flex-wrap gap-1.5">
                {data.recent.slice(0, 20).reverse().map((r, i) => (
                  <motion.span
                    key={i}
                    initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: i * 0.03, type: 'spring', stiffness: 500, damping: 25 }}
                    title={`${gameTitle(r.gameType)} · ${new Date(r.at).toLocaleDateString()}`}
                    className={cx('grid size-7 place-items-center rounded-lg text-[11px] font-black text-white',
                      r.result === 'win' ? 'bg-success' : r.result === 'draw' ? 'bg-muted' : 'bg-danger')}
                  >
                    {r.result === 'win' ? tr('П') : r.result === 'draw' ? tr('Н') : tr('Пр')}
                  </motion.span>
                ))}
              </div>
            )}
          </Glass>

          <SectionTitle right={<BarChart3 className="size-4 text-muted" />}>{tr('Рейтинг')}</SectionTitle>
          <Glass className="p-4">
            {games.length > 1 && (
              <div className="mb-2 flex gap-1.5 overflow-x-auto">
                {games.map((g) => (
                  <button key={g.gameType} type="button" onClick={() => setGame(g.gameType)} className={cx('h-8 shrink-0 rounded-full px-3 text-xs font-bold', sel === g.gameType ? 'bg-accent-gradient text-on-accent' : 'bg-surface-strong text-muted')}>
                    {gameTitle(g.gameType)}
                  </button>
                ))}
              </div>
            )}
            <RatingLine points={ratingPoints} />
          </Glass>

          <SectionTitle right={<Swords className="size-4 text-muted" />}>{tr('По играм')}</SectionTitle>
          <Glass className="divide-y divide-line overflow-hidden">
            {games.length === 0 && <p className="p-4 text-sm text-muted">{tr('Пока нет онлайн-партий.')}</p>}
            {games.map((g) => (
              <div key={g.gameType} className="px-4 py-3">
                <div className="flex items-baseline justify-between">
                  <span className="font-bold">{gameTitle(g.gameType)}</span>
                  <span className="text-xs text-muted tabular-nums">{tr('рейтинг')} <b className="text-ink">{g.rating}</b> · {tr('серия')} {g.bestStreak}</span>
                </div>
                <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-surface-strong">
                  <motion.span className="bg-success" initial={{ width: 0 }} animate={{ width: `${pct(g.wins, g.played)}%` }} transition={{ duration: 0.8 }} />
                  <motion.span className="bg-muted/60" initial={{ width: 0 }} animate={{ width: `${pct(g.draws, g.played)}%` }} transition={{ duration: 0.8 }} />
                </div>
                <p className="mt-1 text-[11px] text-muted tabular-nums">{g.played} {tr('игр')} · {g.wins} {tr('побед')} · {pct(g.wins, g.played)}%</p>
              </div>
            ))}
          </Glass>

          <SectionTitle right={<Users className="size-4 text-muted" />}>{tr('Частые соперники')}</SectionTitle>
          <Glass className="divide-y divide-line overflow-hidden">
            {data.opponents.length === 0 && <p className="p-4 text-sm text-muted">{tr('Сыграйте с живыми игроками — они появятся здесь.')}</p>}
            {data.opponents.map((o, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-2.5">
                <Avatar name={o.firstName} src={o.photoUrl} size={34} />
                <span className="min-w-0 flex-1 truncate font-bold">{o.firstName}</span>
                <span className="text-xs text-muted tabular-nums">{o.games} {tr('игр')} · <b className={o.wins * 2 >= o.games ? 'text-success' : 'text-danger'}>{pct(o.wins, o.games)}%</b></span>
              </div>
            ))}
          </Glass>
        </>
      )}
    </div>
  );
}
