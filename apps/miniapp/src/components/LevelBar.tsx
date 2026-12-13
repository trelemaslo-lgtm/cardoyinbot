import { motion } from 'framer-motion';
import { levelProgress } from '@card-arena/shared-types';
import { tr } from '../i18n';

export function LevelBar({ xp, compact }: { xp: number; compact?: boolean }) {
  const p = levelProgress(xp);
  return (
    <div className="w-full">
      {!compact && (
        <div className="mb-1.5 flex justify-between text-xs font-semibold">
          <span className="text-accent">{tr('Уровень')} {p.level}</span>
          <span className="text-muted tabular-nums">{p.needed ? `${p.current} / ${p.needed} XP` : 'MAX'}</span>
        </div>
      )}
      <div className="h-2 overflow-hidden rounded-full bg-surface-strong ring-1 ring-line">
        <motion.div className="bg-accent-gradient h-full rounded-full" initial={{ width: 0 }} animate={{ width: `${Math.max(3, p.ratio * 100)}%` }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
      </div>
    </div>
  );
}
