import { Settings } from 'lucide-react';
import { GAMES, leagueForRating } from '@card-arena/shared-types';
import { useNavigate } from 'react-router';
import { Avatar } from '../components/Avatar';
import { LevelBar } from '../components/LevelBar';
import { Badge, Button, Glass, SectionTitle } from '../components/ui';
import { useMe } from '../state/session';

export function ProfilePage() {
  const me = useMe();
  const navigate = useNavigate();
  const played = me.stats.reduce((a, s) => a + s.played, 0);
  const wins = me.stats.reduce((a, s) => a + s.wins, 0);
  const best = Math.max(...me.stats.map((s) => s.bestStreak), 0);
  const rating = Math.max(...me.stats.map((s) => s.rating), 1000);
  const since = new Date(me.user.createdAt).toLocaleDateString('ru-RU', { month: 'short', year: 'numeric' });

  return (
    <div>
      <Glass strong className="relative overflow-hidden px-5 pt-7 pb-5 text-center">
        <div className="pointer-events-none absolute -top-20 left-1/2 h-44 w-64 -translate-x-1/2 rounded-full bg-accent/25 blur-3xl" />
        <div className="relative flex flex-col items-center">
          <Avatar name={me.user.firstName} src={me.user.photoUrl} size={88} ring />
          <h1 className="mt-4 text-2xl font-extrabold">{[me.user.firstName, me.user.lastName].filter(Boolean).join(' ')}</h1>
          {me.user.username && <p className="text-sm text-muted">@{me.user.username}</p>}
          <div className="mt-3 flex gap-2">
            <Badge>{leagueForRating(rating).title}</Badge>
            <Badge tone="muted">С нами с {since}</Badge>
          </div>
          <div className="mt-5 w-full"><LevelBar xp={me.user.xp} /></div>
        </div>
      </Glass>

      <div className="mt-4 grid grid-cols-3 gap-3">
        {[
          { label: 'Партий', value: played },
          { label: 'Побед', value: wins },
          { label: 'Винрейт', value: played ? `${Math.round((wins / played) * 100)}%` : '—' },
        ].map((s) => (
          <Glass key={s.label} className="p-4 text-center">
            <p className="text-2xl font-extrabold text-accent tabular-nums">{s.value}</p>
            <p className="text-xs text-muted">{s.label}</p>
          </Glass>
        ))}
      </div>

      <SectionTitle right={<span className="text-xs text-muted">Лучшая серия: {best}</span>}>По играм</SectionTitle>
      <Glass className="divide-y divide-line overflow-hidden">
        {GAMES.map((g) => {
          const s = me.stats.find((x) => x.gameType === g.id);
          return (
            <div key={g.id} className="flex items-center gap-3 px-4 py-3.5">
              <div className="flex-1">
                <p className="font-bold">{g.title}</p>
                <p className="text-xs text-muted tabular-nums">{s ? `${s.wins} побед · ${s.losses} поражений · ${s.played} игр` : 'нет данных'}</p>
              </div>
              <div className="text-right">
                <p className="font-extrabold text-accent tabular-nums">{s?.rating ?? 1000}</p>
                <p className="text-[10px] tracking-wider text-muted uppercase">рейтинг</p>
              </div>
            </div>
          );
        })}
      </Glass>

      <Button className="mt-5" variant="secondary" block onClick={() => navigate('/settings')} icon={<Settings className="size-5" />}>Настройки</Button>
    </div>
  );
}
