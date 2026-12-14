import { motion, useReducedMotion } from 'framer-motion';
import { useMemo } from 'react';
import { PlayingCard, RANKS, SUITS } from '@card-arena/ui';
import type { WinEffect as WinEffectId } from '@card-arena/shared-types';
import { Confetti } from './Confetti';

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const layer = 'pointer-events-none fixed inset-0 z-[70] overflow-hidden';

/** Falling things (snow, petals, coins): `make` draws one piece. */
function Fall({ count, make, slow = 1 }: { count: number; make: (i: number) => React.ReactNode; slow?: number }) {
  const bits = useMemo(
    () => Array.from({ length: count }, () => ({ x: rnd(0, 100), sway: rnd(-60, 60), delay: rnd(0, 1.2), dur: rnd(2.2, 3.6) * slow, rot: rnd(-360, 360), s: rnd(0.7, 1.3) })),
    [count, slow],
  );
  return (
    <div className={layer} aria-hidden>
      {bits.map((b, i) => (
        <motion.span
          key={i}
          className="absolute top-0"
          style={{ left: `${b.x}%`, scale: b.s }}
          initial={{ y: -40, x: 0, rotate: 0, opacity: 0 }}
          animate={{ y: '108vh', x: [0, b.sway, -b.sway / 2, b.sway / 3], rotate: b.rot, opacity: [0, 1, 1, 0.8, 0] }}
          transition={{ duration: b.dur, delay: b.delay, ease: 'easeIn' }}
        >
          {make(i)}
        </motion.span>
      ))}
    </div>
  );
}

const FIRE = ['#f7d77a', '#f87171', '#60a5fa', '#4ade80', '#f0abfc', '#fde047', '#ffffff'];

function Fireworks() {
  const bursts = useMemo(
    () => Array.from({ length: 5 }, (_, i) => ({ x: rnd(18, 82), y: rnd(14, 48), delay: i * 0.45 + rnd(0, 0.2), color: FIRE[i % FIRE.length]! })),
    [],
  );
  return (
    <div className={layer} aria-hidden>
      {bursts.map((b, bi) => (
        <div key={bi} className="absolute" style={{ left: `${b.x}%`, top: `${b.y}%` }}>
          {/* rocket trail */}
          <motion.span
            className="absolute block h-10 w-[2px] rounded-full"
            style={{ background: `linear-gradient(${b.color}, transparent)`, left: -1 }}
            initial={{ y: 420, opacity: 0 }}
            animate={{ y: [420, 0], opacity: [0, 1, 0] }}
            transition={{ duration: 0.5, delay: b.delay, ease: 'easeOut' }}
          />
          {Array.from({ length: 22 }, (_, i) => {
            const a = (i / 22) * Math.PI * 2;
            const r = rnd(70, 120);
            return (
              <motion.span
                key={i}
                className="absolute block size-[5px] rounded-full"
                style={{ background: i % 4 ? b.color : '#fff', boxShadow: `0 0 8px ${b.color}`, left: -2.5, top: -2.5 }}
                initial={{ x: 0, y: 0, opacity: 0, scale: 1 }}
                animate={{ x: Math.cos(a) * r, y: Math.sin(a) * r + 40, opacity: [0, 1, 1, 0], scale: [1, 1, 0.4] }}
                transition={{ duration: 1.4, delay: b.delay + 0.5, ease: [0.1, 0.8, 0.3, 1] }}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

function CardStorm() {
  const cards = useMemo(
    () => Array.from({ length: 18 }, (_, i) => ({
      suit: SUITS[i % 4]!, rank: RANKS[(i * 5) % RANKS.length]!,
      a: (i / 18) * Math.PI * 2 + rnd(-0.2, 0.2), r: rnd(160, 320), rot: rnd(-540, 540), delay: rnd(0, 0.4),
    })),
    [],
  );
  return (
    <div className={`${layer} grid place-items-center`} aria-hidden>
      {cards.map((c, i) => (
        <motion.div
          key={i}
          className="absolute"
          initial={{ x: 0, y: 0, rotate: 0, scale: 0.2, opacity: 0 }}
          animate={{ x: Math.cos(c.a) * c.r, y: Math.sin(c.a) * c.r, rotate: c.rot, scale: [0.2, 1, 0.9], opacity: [0, 1, 1, 0] }}
          transition={{ duration: 2.2, delay: c.delay, ease: [0.2, 0.7, 0.3, 1] }}
        >
          <PlayingCard suit={c.suit} rank={c.rank} width={40} />
        </motion.div>
      ))}
    </div>
  );
}

function Crown() {
  return (
    <>
      <Fall count={26} slow={1.1} make={(i) => (i % 3 ? <span className="ca-coin block size-4 rounded-full" /> : <span className="text-lg text-[#fde68a]">✦</span>)} />
      <div className={`${layer} grid place-items-center`} aria-hidden>
        <motion.div
          className="absolute size-72 rounded-full"
          style={{ background: 'repeating-conic-gradient(from 0deg, rgba(253,224,71,.28) 0 8deg, transparent 8deg 20deg)', maskImage: 'radial-gradient(circle, #000 25%, transparent 70%)' }}
          initial={{ scale: 0, opacity: 0, rotate: 0 }}
          animate={{ scale: 1.4, opacity: [0, 1, 1, 0], rotate: 90 }}
          transition={{ duration: 2.8, ease: 'easeOut' }}
        />
        <motion.span
          className="relative text-[96px] drop-shadow-[0_0_24px_rgba(253,224,71,.85)]"
          initial={{ y: -300, scale: 0.4, rotate: -20 }}
          animate={{ y: [-300, -120, -130], scale: [0.4, 1.15, 1], rotate: [-20, 6, 0], opacity: [1, 1, 1, 0] }}
          transition={{ duration: 2.8, times: [0, 0.35, 0.5, 1], ease: 'easeOut' }}
        >
          👑
        </motion.span>
      </div>
    </>
  );
}

/** Victory animation chosen in the shop. Purely decorative; reduced-motion users get nothing. */
export function WinEffect({ kind }: { kind: WinEffectId | string | undefined }) {
  const reduce = useReducedMotion();
  if (reduce) return null;
  switch (kind) {
    case 'win-fireworks':
      return <Fireworks />;
    case 'win-gold':
      return <Fall count={40} make={(i) => (i % 4 ? <span className="ca-coin block size-5 rounded-full" /> : <span className="text-xl text-[#fde68a]">✦</span>)} />;
    case 'win-snow':
      return <Fall count={44} slow={1.5} make={(i) => <span className="text-white drop-shadow" style={{ fontSize: 14 + (i % 3) * 6 }}>{i % 2 ? '❄' : '❅'}</span>} />;
    case 'win-tulips':
      return <Fall count={34} slow={1.3} make={(i) => (i % 3 ? <span className="block size-3 rounded-[60%_10%_60%_10%] bg-gradient-to-br from-pink-300 to-rose-500" /> : <span className="text-2xl">🌷</span>)} />;
    case 'win-cards':
      return <CardStorm />;
    case 'win-crown':
      return <Crown />;
    default:
      return <Confetti />;
  }
}
