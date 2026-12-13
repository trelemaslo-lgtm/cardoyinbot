import { motion } from 'framer-motion';
import { RefreshCw, Trophy } from 'lucide-react';
import { GAMES, leagueForRating, type GameType, type LeaderboardEntry, type LeaderboardResponse } from '@card-arena/shared-types';
import { useCallback, useEffect, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { Button, EmptyState, Glass, PageHeader, Segmented, Skeleton, cx } from '../components/ui';
import { api, ApiRequestError } from '../lib/api';
import { useMe } from '../state/session';
import { tr } from '../i18n';

const MEDAL = ['#f7d77a', '#d1d5db', '#d39a6a'];

function Row({ e, me }: { e: LeaderboardEntry; me?: boolean }) {
  return (
    <div className={cx('flex items-center gap-3 px-4 py-3', me && 'bg-accent/10')}>
      <span className="w-7 text-center text-sm font-extrabold tabular-nums" style={{ color: MEDAL[e.rank - 1] }}>
        {e.rank <= 3 ? <Trophy className="mx-auto size-5" /> : e.rank}
      </span>
      <Avatar name={e.firstName} src={e.photoUrl} size={38} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{e.firstName}{me && <span className="text-accent"> {tr('· вы')}</span>}</p>
        <p className="text-xs text-muted">{tr('Ур.')} {e.level} · {tr(leagueForRating(e.rating).title)} · {e.wins}/{e.played}</p>
      </div>
      <span className="font-extrabold text-accent tabular-nums">{e.rating}</span>
    </div>
  );
}

export function LeaderboardPage() {
  const me = useMe();
  const [game, setGame] = useState<GameType>('durak');
  const [period, setPeriod] = useState<'all' | 'weekly'>('all');
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setData(null);
    setError(null);
    try {
      setData(await api.leaderboard(game, period));
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : tr('Ошибка загрузки'));
    }
  }, [game, period]);

  useEffect(() => {
    void load();
  }, [load]);

  const meInTop = data?.me && data.entries.some((e) => e.userId === data.me!.userId);

  return (
    <div>
      <PageHeader title={tr('Рейтинг')} subtitle={period === 'weekly' ? tr('Очки за текущую неделю') : tr('Рейтинг за всё время')} />
      <div className="-mx-5 mb-3 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
        {GAMES.map((g) => (
          <button key={g.id} type="button" onClick={() => setGame(g.id)} aria-pressed={g.id === game}
            className={cx('flex-none rounded-full px-4 py-2 text-sm font-bold transition-all', g.id === game ? 'bg-accent-gradient text-on-accent' : 'glass text-muted')}>
            {tr(g.title)}
          </button>
        ))}
      </div>
      <Segmented size="sm" value={period} onChange={setPeriod} options={[{ value: 'all', label: tr('Всё время') }, { value: 'weekly', label: tr('Неделя') }]} />

      <div className="mt-4">
        {error ? (
          <EmptyState icon={<RefreshCw className="size-7" />} title={tr('Не загрузилось')} text={error} action={<Button block variant="secondary" onClick={() => void load()}>{tr('Повторить')}</Button>} />
        ) : !data ? (
          <div className="space-y-2">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-16" />)}</div>
        ) : data.entries.length === 0 ? (
          <EmptyState icon={<Trophy className="size-7" />} title={tr('Таблица пока пуста')} text={tr('Рейтинг появится после первых сыгранных онлайн-партий. Станьте первым!')} />
        ) : (
          <Glass className="divide-y divide-line overflow-hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {data.entries.map((e, i) => (
              <motion.div key={e.userId} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 12) * 0.025 }}>
                <Row e={e} me={e.userId === me.user.id} />
              </motion.div>
            ))}
          </Glass>
        )}
        {data?.me && !meInTop && (
          <Glass strong className="mt-3 overflow-hidden"><Row e={data.me} me /></Glass>
        )}
      </div>
    </div>
  );
}
