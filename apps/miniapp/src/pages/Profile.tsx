import { Award, Check, Gift, Settings } from 'lucide-react';
import { GAMES, leagueForRating, type HistoryEntry, type ProgressResponse } from '@card-arena/shared-types';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../lib/api';
import { haptic } from '../lib/telegram';
import { sfx } from '../lib/sound';
import { useSession } from '../state/session';
import { Avatar } from '../components/Avatar';
import { LevelBar } from '../components/LevelBar';
import { Badge, Button, cx, Glass, SectionTitle, Skeleton } from '../components/ui';
import { useMe } from '../state/session';
import { fmtDate, tr } from '../i18n';

export function ProfilePage() {
  const me = useMe();
  const navigate = useNavigate();
  const played = me.stats.reduce((a, s) => a + s.played, 0);
  const wins = me.stats.reduce((a, s) => a + s.wins, 0);
  const best = Math.max(...me.stats.map((s) => s.bestStreak), 0);
  const rating = Math.max(...me.stats.map((s) => s.rating), 1000);
  const since = fmtDate(me.user.createdAt, { year: true });

  return (
    <div>
      <Glass strong className="relative overflow-hidden px-5 pt-7 pb-5 text-center">
        <div className="pointer-events-none absolute -top-20 left-1/2 h-44 w-64 -translate-x-1/2 rounded-full bg-accent/25 blur-3xl" />
        <div className="relative flex flex-col items-center">
          <Avatar name={me.user.firstName} src={me.user.photoUrl} size={88} ring />
          <h1 className="mt-4 text-2xl font-extrabold">{[me.user.firstName, me.user.lastName].filter(Boolean).join(' ')}</h1>
          {me.user.username && <p className="text-sm text-muted">@{me.user.username}</p>}
          <div className="mt-3 flex gap-2">
            <Badge>{tr(leagueForRating(rating).title)}</Badge>
            <Badge tone="muted">{tr('С нами с')} {since}</Badge>
          </div>
          <div className="mt-5 w-full"><LevelBar xp={me.user.xp} /></div>
        </div>
      </Glass>

      <div className="mt-4 grid grid-cols-3 gap-3">
        {[
          { label: tr('Партий'), value: played },
          { label: tr('Побед'), value: wins },
          { label: tr('Винрейт'), value: played ? `${Math.round((wins / played) * 100)}%` : '—' },
        ].map((s) => (
          <Glass key={s.label} className="p-4 text-center">
            <p className="text-2xl font-extrabold text-accent tabular-nums">{s.value}</p>
            <p className="text-xs text-muted">{s.label}</p>
          </Glass>
        ))}
      </div>

      <SectionTitle right={<span className="text-xs text-muted">{tr('Лучшая серия:')} {best}</span>}>{tr('По играм')}</SectionTitle>
      <Glass className="divide-y divide-line overflow-hidden">
        {GAMES.map((g) => {
          const s = me.stats.find((x) => x.gameType === g.id);
          return (
            <div key={g.id} className="flex items-center gap-3 px-4 py-3.5">
              <div className="flex-1">
                <p className="font-bold">{tr(g.title)}</p>
                <p className="text-xs text-muted tabular-nums">{s ? tr('{0} побед · {1} поражений · {2} игр', { 0: s.wins, 1: s.losses, 2: s.played }) : tr('нет данных')}</p>
              </div>
              <div className="text-right">
                <p className="font-extrabold text-accent tabular-nums">{s?.rating ?? 1000}</p>
                <p className="text-[10px] tracking-wider text-muted uppercase">{tr('рейтинг')}</p>
              </div>
            </div>
          );
        })}
      </Glass>

      <Progress />
      <History />

      <Button className="mt-5" variant="secondary" block onClick={() => navigate('/settings')} icon={<Settings className="size-5" />}>{tr('Настройки')}</Button>
    </div>
  );
}

function Progress() {
  const { refresh } = useSession();
  const [p, setP] = useState<ProgressResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    api.progress().then(setP).catch(() => undefined);
  }, []);
  if (!p) return <Skeleton className="mt-5 h-40" />;

  const claim = async (id: string) => {
    setBusy(id);
    try {
      setP(await api.claimMission(id));
      haptic.notify('success');
      sfx.success();
      refresh().catch(() => undefined);
    } catch {
      haptic.notify('error');
    } finally {
      setBusy(null);
    }
  };
  const unlocked = p.achievements.filter((a) => a.unlockedAt).length;

  return (
    <>
      <SectionTitle right={<span className="text-xs text-muted">{tr('обновляются каждый день')}</span>}>{tr('Задания дня')}</SectionTitle>
      <Glass className="divide-y divide-line overflow-hidden">
        {p.missions.map((m) => (
          <div key={m.id} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-bold">{tr(m.title)}</p>
              <p className="text-xs text-muted">{tr(m.description)}</p>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-strong">
                <div className="bg-accent-gradient h-full rounded-full" style={{ width: `${Math.min(100, (m.progress / m.goal) * 100)}%` }} />
              </div>
            </div>
            {m.claimed ? (
              <span className="flex items-center gap-1 text-xs font-bold text-muted"><Check className="size-4" /> {tr('получено')}</span>
            ) : m.completed ? (
              <Button className="h-9 px-3 text-sm" loading={busy === m.id} icon={<Gift className="size-4" />} onClick={() => claim(m.id)}>+{m.xpReward}</Button>
            ) : (
              <span className="text-xs font-bold text-muted tabular-nums">{m.progress}/{m.goal}</span>
            )}
          </div>
        ))}
      </Glass>

      <SectionTitle right={<span className="text-xs text-muted tabular-nums">{unlocked} {tr('из')} {p.achievements.length}</span>}>{tr('Достижения')}</SectionTitle>
      <div className="grid grid-cols-2 gap-2">
        {p.achievements.map((a) => (
          <Glass key={a.id} className={cx('p-3', !a.unlockedAt && 'opacity-60')}>
            <div className="flex items-center gap-2">
              <span className={cx('grid size-8 place-items-center rounded-xl', a.unlockedAt ? 'bg-accent-gradient text-on-accent' : 'bg-surface-strong text-muted')}>
                <Award className="size-4" />
              </span>
              <p className="min-w-0 flex-1 text-sm leading-tight font-bold">{tr(a.title)}</p>
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-muted">{tr(a.description)}</p>
            <p className="mt-1 text-[11px] font-bold tabular-nums">
              {a.unlockedAt ? <span className="text-accent">{tr('получено · +')}{a.xpReward} XP</span> : `${Math.min(a.progress, a.goal)}/${a.goal} · +${a.xpReward} XP`}
            </p>
          </Glass>
        ))}
      </div>
    </>
  );
}

const RESULT: Record<HistoryEntry['result'], { text: string; tone: string }> = {
  win: { text: tr('Победа'), tone: 'text-accent' },
  loss: { text: tr('Поражение'), tone: 'text-danger' },
  draw: { text: tr('Ничья'), tone: 'text-muted' },
  abandoned: { text: tr('Выход'), tone: 'text-danger' },
};

function History() {
  const [h, setH] = useState<HistoryEntry[] | null>(null);
  useEffect(() => {
    api.history().then(setH).catch(() => setH([]));
  }, []);
  if (!h) return null;
  return (
    <>
      <SectionTitle>{tr('История онлайн-партий')}</SectionTitle>
      {h.length === 0 ? (
        <p className="text-sm text-muted">{tr('Сыграйте первую онлайн-партию — она появится здесь.')}</p>
      ) : (
        <Glass className="divide-y divide-line overflow-hidden">
          {h.map((g) => {
            const r = RESULT[g.result];
            const title = tr(GAMES.find((x) => x.id === g.gameType)?.title ?? g.gameType);
            const result = g.gameType === 'durak' && g.result === 'loss' ? tr('Дурак') : r.text;
            return (
              <div key={g.gameId} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-bold">
                    {title} <span className={cx('text-sm', r.tone)}>· {result}</span>
                  </p>
                  <p className="truncate text-xs text-muted">
                    {fmtDate(g.finishedAt, { day: true, time: true })} · {g.players.map((p) => p.firstName).join(', ')}
                  </p>
                </div>
                <div className="text-right text-xs font-bold tabular-nums">
                  <p className="text-accent">+{g.xpGained} XP</p>
                  {g.rated && <p className={g.ratingDelta >= 0 ? 'text-accent' : 'text-danger'}>{g.ratingDelta >= 0 ? `+${g.ratingDelta}` : g.ratingDelta}</p>}
                </div>
              </div>
            );
          })}
        </Glass>
      )}
    </>
  );
}
