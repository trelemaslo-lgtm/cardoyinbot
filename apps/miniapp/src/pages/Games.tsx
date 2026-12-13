import { motion } from 'framer-motion';
import { ChevronRight, Users } from 'lucide-react';
import { GAMES } from '@card-arena/shared-types';
import { Link } from 'react-router';
import { GameArt } from '../components/GameArt';
import { Badge, PageHeader } from '../components/ui';
import { haptic } from '../lib/telegram';
import { useMe } from '../state/session';
import { tr } from '../i18n';

export function GamesPage() {
  const me = useMe();
  return (
    <div>
      <PageHeader title={tr('Игры')} subtitle={tr('Классические правила, без ставок и случайных бонусов')} />
      <div className="space-y-3">
        {GAMES.map((g, i) => (
          <motion.div key={g.id} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}>
            <Link to={`/games/${g.id}`} onClick={() => haptic.tap()} className="glass flex items-center gap-4 rounded-3xl p-4 active:scale-[0.98] transition-transform">
              <GameArt game={g.id} fourColor={me.settings.fourColorSuits} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-extrabold">{tr(g.title)}</h2>
                  {g.teams && <Badge tone="muted">2 × 2</Badge>}
                </div>
                <p className="truncate text-sm text-muted">{tr(g.subtitle)}</p>
                <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-accent">
                  <Users className="size-3.5" /> {g.minPlayers === g.maxPlayers ? g.minPlayers : `${g.minPlayers}–${g.maxPlayers}`} {tr('игрока ·')} {g.deck} {tr('карт')}
                </p>
              </div>
              <ChevronRight className="size-5 text-muted" />
            </Link>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
