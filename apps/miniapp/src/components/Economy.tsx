import { AnimatePresence, motion } from 'framer-motion';
import { TIERS, TITLE_INFO, type TitleId } from '@card-arena/shared-types';
import { useEffect } from 'react';
import { cx } from './ui';
import { tr } from '../i18n';

/** A small gold coin with the CardCoin amount. */
export function Coins({ value, className, size = 'md' }: { value: number; className?: string; size?: 'sm' | 'md' | 'lg' }) {
  const coin = size === 'lg' ? 'size-6 text-[11px]' : size === 'sm' ? 'size-3.5 text-[7px]' : 'size-4 text-[8px]';
  return (
    <span className={cx('inline-flex items-center gap-1 font-extrabold tabular-nums', className)}>
      <span className={cx('ca-coin grid place-items-center rounded-full font-black text-[#6b4200]', coin)} aria-hidden>C</span>
      {value.toLocaleString('ru-RU').replace(/,/g, ' ')}
      <span className="sr-only"> CC</span>
    </span>
  );
}

export function TitleLabel({ id, className }: { id?: string | null; className?: string }) {
  if (!id || id === 'none') return null;
  const t = TITLE_INFO[id as TitleId];
  if (!t) return null;
  return (
    <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-extrabold tracking-wide uppercase', t.premium ? 'bg-[#f5c542]/15 text-[#f5c542] ring-1 ring-[#f5c542]/40' : 'bg-accent/12 text-accent ring-1 ring-accent/25', className)}>
      {tr(t.title)}
    </span>
  );
}

/** Medal for an achievement tier (1 = Bronze … 7 = King). */
export function TierMedal({ tier, size = 28, dim }: { tier: number; size?: number; dim?: boolean }) {
  const t = TIERS[Math.max(0, Math.min(6, tier - 1))]!;
  const glyph = ['Ⅰ', 'Ⅱ', 'Ⅲ', '♛', '◆', '⚔', '♚'][tier - 1] ?? '•';
  return (
    <span
      title={tr(t.title)}
      className={cx('grid flex-none place-items-center rounded-full font-black', dim && 'opacity-30 grayscale')}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.45,
        color: '#1a1205',
        background: `radial-gradient(circle at 35% 30%, #ffffffcc 0%, ${t.color} 45%, ${t.color} 70%, #00000066 130%)`,
        boxShadow: dim ? undefined : `0 0 ${size * 0.35}px ${t.color}88, inset 0 -2px 0 #00000033`,
      }}
    >
      {glyph}
    </span>
  );
}

/**
 * The Premium animation: a crown drops in, a gold ring bursts and sparkles fly out. Used when Premium is
 * bought and when a Premium player enters a lobby.
 */
export function PremiumBurst({ show, title, subtitle, onDone }: { show: boolean; title: string; subtitle?: string; onDone: () => void }) {
  useEffect(() => {
    if (!show) return;
    const t = setTimeout(onDone, 2600);
    return () => clearTimeout(t);
  }, [show, onDone]);
  const sparks = Array.from({ length: 14 }, (_, i) => i);
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="pointer-events-none fixed inset-0 z-[70] grid place-items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.4 } }}
          role="status"
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(245,197,66,.28),rgba(0,0,0,.55)_70%)]" />
          <div className="relative flex flex-col items-center">
            <motion.span
              className="absolute top-6 size-40 rounded-full border-4 border-[#f5c542]"
              initial={{ scale: 0.2, opacity: 1 }}
              animate={{ scale: 2.4, opacity: 0 }}
              transition={{ duration: 1.1, delay: 0.35, ease: 'easeOut' }}
            />
            {sparks.map((i) => {
              const a = (i / sparks.length) * Math.PI * 2;
              return (
                <motion.span
                  key={i}
                  className="absolute top-20 text-lg"
                  initial={{ x: 0, y: 0, opacity: 0, scale: 0.4 }}
                  animate={{ x: Math.cos(a) * 140, y: Math.sin(a) * 140, opacity: [0, 1, 0], scale: 1 }}
                  transition={{ duration: 1.2, delay: 0.4 + (i % 3) * 0.05, ease: 'easeOut' }}
                >
                  {i % 2 ? '✦' : '✧'}
                </motion.span>
              );
            })}
            <motion.span
              className="text-[88px] leading-none drop-shadow-[0_0_24px_rgba(245,197,66,.9)]"
              initial={{ y: -260, rotate: -25, scale: 0.6 }}
              animate={{ y: 0, rotate: 0, scale: [0.6, 1.25, 1] }}
              transition={{ type: 'spring', stiffness: 220, damping: 13 }}
            >
              👑
            </motion.span>
            <motion.p className="ca-premium-name mt-3 text-3xl font-black" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45 }}>
              {title}
            </motion.p>
            {subtitle && (
              <motion.p className="mt-1 text-sm font-bold text-[#fff7e0]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }}>
                {subtitle}
              </motion.p>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
