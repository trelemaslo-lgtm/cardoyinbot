import { BarChart3, Check, Gift, Settings, ShoppingBag } from 'lucide-react';
import { GAMES, leagueForRating, TIERS, type AchievementTrack, type HistoryEntry, type ProgressResponse } from '@card-arena/shared-types';
import { Coins, TierMedal, TitleLabel } from '../components/Economy';
import { premiumOf } from '../lib/cosmetics';
import { errorText } from '../lib/api';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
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
          <Avatar name={me.user.firstName} src={me.user.photoUrl} size={88} ring frame={me.settings.avatarFrame} premium={premiumOf(me)} />
          <h1 className={cx('mt-4 text-2xl font-extrabold', premiumOf(me) && 'ca-premium-name')}>{[me.user.firstName, me.user.lastName].filter(Boolean).join(' ')}</h1>
          <TitleLabel id={me.settings.title} className="mt-1" />
          {me.user.username && <p className="text-sm text-muted">@{me.user.username}</p>}
          <div className="mt-3 flex gap-2">
            <Badge>{tr(leagueForRating(rating).title)}</Badge>
            <Badge tone="muted">{tr('С нами с')} {since}</Badge>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <Coins value={me.user.coins} size="lg" />
            {premiumOf(me) && (
              <span className="rounded-full bg-[#f5c542]/15 px-2.5 py-0.5 text-[11px] font-extrabold text-[#f5c542] ring-1 ring-[#f5c542]/40">
                👑 {tr('Премиум до {0}', { 0: fmtDate(me.user.premiumUntil!, { day: true }) })}
              </span>
            )}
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

      <Link to="/stats" onClick={() => haptic.tap()} className="ca-premium-card mt-4 flex items-center gap-3 rounded-3xl px-4 py-3 active:scale-[0.98]">
        <BarChart3 className="size-6 text-[#f5c542]" />
        <span className="flex-1">
          <span className="block font-extrabold">{tr('Подробная статистика')}</span>
          <span className="block text-xs text-[#fff7e0]/75">{tr('Графики, форма и соперники · Премиум')}</span>
        </span>
        <span aria-hidden>👑</span>
      </Link>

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

      <div className="mt-5 grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={() => navigate('/shop')} icon={<ShoppingBag className="size-5" />}>{tr('Магазин')}</Button>
        <Button variant="secondary" onClick={() => navigate('/settings')} icon={<Settings className="size-5" />}>{tr('Настройки')}</Button>
      </div>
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

      <Tracks />
    </>
  );
}

/** Tiered achievements: Bronze → Silver → Gold → Crown → Brilliant → Conqueror → King. */
function Tracks() {
  const { setWallet, me } = useSession();
  const [list, setList] = useState<AchievementTrack[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reward, setReward] = useState<{ id: string; value: number } | null>(null);
  useEffect(() => {
    api.achievements().then(setList).catch((e) => setError(errorText(e)));
  }, []);
  if (error) return <p className="mt-5 text-sm text-danger">{error}</p>;
  if (!list) return <Skeleton className="mt-5 h-60" />;

  const claim = async (id: string) => {
    setBusy(id);
    try {
      const r = await api.claimAchievement(id);
      setList(r.tracks);
      setReward({ id, value: r.reward });
      if (me) setWallet({ coins: r.coins, premiumUntil: me.user.premiumUntil });
      haptic.notify('success');
      sfx.success();
    } catch (e) {
      haptic.notify('error');
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };
  const medals = list.reduce((a, t) => a + t.reached, 0);

  return (
    <>
      <SectionTitle right={<span className="text-xs text-muted tabular-nums">{medals} / {list.length * TIERS.length}</span>}>{tr('Достижения')}</SectionTitle>
      <div className="space-y-2">
        {list.map((t) => {
          const next = t.thresholds[t.reached];
          const prev = t.reached > 0 ? t.thresholds[t.reached - 1]! : 0;
          const ratio = next === undefined ? 1 : Math.max(0, Math.min(1, (t.value - prev) / (next - prev)));
          const unclaimed = t.reached - t.claimed;
          const pay = TIERS.slice(t.claimed, t.reached).reduce((a, x) => a + x.reward, 0);
          return (
            <Glass key={t.id} className="p-3">
              <div className="flex items-center gap-3">
                <TierMedal tier={Math.max(1, t.reached)} size={36} dim={t.reached === 0} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-bold">{tr(t.title)}</span>
                    <span className="text-[11px] font-bold whitespace-nowrap text-muted">{t.reached > 0 ? tr(TIERS[t.reached - 1]!.title) : tr('нет медали')}</span>
                  </p>
                  <p className="text-[11px] text-muted">
                    {tr(t.description)} · <span className="tabular-nums">{next === undefined ? t.value : `${t.value} / ${next}`}</span>
                  </p>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-strong">
                    <div className="h-full rounded-full transition-[width]" style={{ width: `${ratio * 100}%`, background: TIERS[Math.min(6, t.reached)]!.color }} />
                  </div>
                </div>
                {unclaimed > 0 ? (
                  <Button className="h-9 px-3 text-sm" loading={busy === t.id} onClick={() => void claim(t.id)} icon={<Gift className="size-4" />}>
                    <Coins value={pay} size="sm" />
                  </Button>
                ) : reward?.id === t.id ? (
                  <span className="text-xs font-extrabold text-accent">+{reward.value}</span>
                ) : null}
              </div>
              <div className="mt-2 flex justify-between px-1">
                {TIERS.map((x, i) => (
                  <TierMedal key={x.id} tier={i + 1} size={20} dim={i >= t.reached} />
                ))}
              </div>
            </Glass>
          );
        })}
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
