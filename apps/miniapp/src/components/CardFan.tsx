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

/** Hero animation: cards are dealt from the deck and fan out. Purely decorative. */
export function CardFan({ skin, fourColor, width = 74 }: { skin: CardSkin; fourColor: boolean; width?: number }) {
  const reduce = useReducedMotion();
  const mid = (HAND.length - 1) / 2;
  return (
    <div className="relative mx-auto" style={{ height: width * 2.05, width: width * 3.6 }} aria-hidden>
      <motion.div
        className="absolute left-1/2 top-1"
        style={{ marginLeft: -width / 2 }}
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <PlayingCard faceDown skin={skin} width={width} style={{ transform: 'translate(3px,3px)', position: 'absolute' }} />
        <PlayingCard faceDown skin={skin} width={width} />
      </motion.div>
      {HAND.map((c, i) => {
        const offset = i - mid;
        return (
          <motion.div
            key={i}
            className="absolute left-1/2 top-2"
            style={{ marginLeft: -width / 2, transformOrigin: '50% 140%' }}
            initial={reduce ? false : { y: 0, rotate: 0, x: 0, opacity: 0, rotateY: 180 }}
            animate={{ x: offset * width * 0.42, y: Math.abs(offset) * 6 + 10, rotate: offset * 11, opacity: 1, rotateY: 0 }}
            transition={{ delay: 0.15 + i * 0.09, type: 'spring', stiffness: 170, damping: 17 }}
            whileHover={{ y: Math.abs(offset) * 6 - 6 }}
          >
            <PlayingCard suit={c.suit} rank={c.rank} fourColor={fourColor} width={width} />
          </motion.div>
        );
      })}
    </div>
  );
}
