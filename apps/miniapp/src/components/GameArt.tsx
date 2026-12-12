import { PlayingCard, type Rank, type Suit } from '@card-arena/ui';
import type { GameType } from '@card-arena/shared-types';

const ART: Record<GameType, [Suit, Rank][]> = {
  durak: [['spades', '6'], ['hearts', 'A']],
  kozel: [['clubs', 'Q'], ['spades', 'J']],
  game108: [['diamonds', 'Q'], ['spades', '6']],
  thousand: [['hearts', 'K'], ['hearts', 'Q']],
};

export function GameArt({ game, fourColor, width = 40 }: { game: GameType; fourColor: boolean; width?: number }) {
  const [a, b] = ART[game];
  return (
    <div className="relative flex-none" style={{ width: width * 1.7, height: width * 1.55 }} aria-hidden>
      <PlayingCard suit={a![0]} rank={a![1]} width={width} fourColor={fourColor} style={{ position: 'absolute', left: 0, top: 4, transform: 'rotate(-10deg)' }} />
      <PlayingCard suit={b![0]} rank={b![1]} width={width} fourColor={fourColor} style={{ position: 'absolute', right: 0, top: 0, transform: 'rotate(8deg)' }} />
    </div>
  );
}
