import { motion, useReducedMotion } from 'framer-motion';
import { PlayingCard, type Rank, type Suit } from '@card-arena/ui';
import type { CardSkin } from '@card-arena/shared-types';

const HAND: { suit: Suit; rank: Rank }[] = [
  { suit: 'hearts', rank: '10' },
  { suit: 'clubs', rank: 'J' },
  { suit: 'spades', rank: 'A' },
  { suit: 'diamonds', rank: 'K' },
  { suit: 'hearts', rank: 'Q' },
];

/** A card that turns over in 3D: the back shows first, then the face. */
function Flip({ suit, rank, skin, fourColor, width, delay, reduce }: { suit: Suit; rank: Rank; skin: CardSkin; fourColor: boolean; width: number; delay: number; reduce: boolean | null }) {
  const face = { position: 'absolute' as const, inset: 0, backfaceVisibility: 'hidden' as const, WebkitBackfaceVisibility: 'hidden' as const };
  return (
    <motion.div
      style={{ width, height: Math.round((width * 7) / 5), position: 'relative', transformStyle: 'preserve-3d' }}
      initial={reduce ? false : { rotateY: 180 }}
      animate={{ rotateY: 0 }}
      transition={{ delay: delay + 0.25, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
    >
      <div style={face}>
        <PlayingCard suit={suit} rank={rank} fourColor={fourColor} width={width} />
      </div>
      <div style={{ ...face, transform: 'rotateY(180deg)' }}>
        <PlayingCard faceDown skin={skin} width={width} />
      </div>
    </motion.div>
  );
}

/** Hero animation: cards are dealt from the deck, fan out and turn face up, then the fan gently breathes. */
export function CardFan({ skin, fourColor, width = 74 }: { skin: CardSkin; fourColor: boolean; width?: number }) {
  const reduce = useReducedMotion();
  const mid = (HAND.length - 1) / 2;
  return (
    <motion.div
      className="relative mx-auto"
      style={{ height: width * 2.05, width: width * 3.6, perspective: 900 }}
      aria-hidden
      animate={reduce ? undefined : { y: [0, -4, 0] }}
      transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut', delay: 1.4 }}
    >
      <motion.div className="absolute left-1/2 top-1" style={{ marginLeft: -width / 2 }} initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }}>
        <PlayingCard faceDown skin={skin} width={width} style={{ transform: 'translate(4px,4px)', position: 'absolute' }} />
        <PlayingCard faceDown skin={skin} width={width} style={{ transform: 'translate(2px,2px)', position: 'absolute' }} />
        <PlayingCard faceDown skin={skin} width={width} />
      </motion.div>
      {HAND.map((c, i) => {
        const offset = i - mid;
        const delay = 0.15 + i * 0.09;
        return (
          <motion.div
            key={i}
            className="absolute left-1/2 top-2"
            style={{ marginLeft: -width / 2, transformOrigin: '50% 140%', transformStyle: 'preserve-3d' }}
            initial={reduce ? false : { y: 0, rotate: 0, x: 0, opacity: 0 }}
            animate={{ x: offset * width * 0.42, y: Math.abs(offset) * 6 + 10, rotate: offset * 11, opacity: 1 }}
            transition={{ delay, type: 'spring', stiffness: 170, damping: 17 }}
            whileHover={{ y: Math.abs(offset) * 6 - 8 }}
            whileTap={{ y: Math.abs(offset) * 6 - 8, scale: 1.04 }}
          >
            <Flip suit={c.suit} rank={c.rank} skin={skin} fourColor={fourColor} width={width} delay={delay} reduce={reduce} />
          </motion.div>
        );
      })}
    </motion.div>
  );
}
