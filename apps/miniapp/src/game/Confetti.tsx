import { motion } from 'framer-motion';
import { useMemo } from 'react';

const COLORS = ['#f7d77a', '#d4af37', '#f87171', '#60a5fa', '#4ade80', '#f0abfc', '#ffffff'];
const SUITS = ['♠', '♥', '♦', '♣'];

/** A short burst of confetti and suit symbols for a win. Purely decorative. */
export function Confetti({ count = 46 }: { count?: number }) {
  const bits = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        x: Math.random() * 100,
        drift: (Math.random() - 0.5) * 160,
        delay: Math.random() * 0.5,
        dur: 1.8 + Math.random() * 1.4,
        rot: (Math.random() - 0.5) * 720,
        color: COLORS[i % COLORS.length]!,
        suit: i % 5 === 0 ? SUITS[i % 4]! : null,
        size: 6 + Math.random() * 6,
      })),
    [count],
  );
  return (
    <div className="pointer-events-none fixed inset-0 z-[70] overflow-hidden" aria-hidden>
      {bits.map((b, i) => (
        <motion.span
          key={i}
          className="absolute top-0 font-bold"
          style={{ left: `${b.x}%`, color: b.color, fontSize: b.size * 2.2 }}
          initial={{ y: -30, x: 0, rotate: 0, opacity: 1 }}
          animate={{ y: '105vh', x: b.drift, rotate: b.rot, opacity: [1, 1, 0.9, 0] }}
          transition={{ duration: b.dur, delay: b.delay, ease: 'easeIn' }}
        >
          {b.suit ?? <span className="block rounded-[2px]" style={{ width: b.size, height: b.size * 0.45, background: b.color }} />}
        </motion.span>
      ))}
    </div>
  );
}
