import type { CSSProperties } from 'react';
import { RANK_LABEL_RU, SUIT_SYMBOL, suitColor, type Rank, type Suit } from './cards';

export type CardBackSkin = 'classic' | 'arctic-blue' | 'royal-gold';

export interface PlayingCardProps {
  suit?: Suit;
  rank?: Rank;
  faceDown?: boolean;
  skin?: CardBackSkin;
  fourColor?: boolean;
  /** Card width in px; height follows the standard 5:7 ratio. */
  width?: number;
  className?: string;
  style?: CSSProperties;
}

const BACKS: Record<CardBackSkin, { bg: string; border: string; pattern: string; emblem: string }> = {
  classic: {
    bg: 'linear-gradient(145deg,#7f1d1d,#450a0a)',
    border: '#fca5a5',
    pattern: 'repeating-linear-gradient(45deg,rgba(255,255,255,.08) 0 2px,transparent 2px 8px),repeating-linear-gradient(-45deg,rgba(255,255,255,.08) 0 2px,transparent 2px 8px)',
    emblem: '#fecaca',
  },
  'arctic-blue': {
    bg: 'linear-gradient(145deg,#1e3a8a,#0c1a4b)',
    border: '#93c5fd',
    pattern: 'radial-gradient(circle at 50% 50%,rgba(147,197,253,.18) 0 2px,transparent 3px) 0 0/10px 10px',
    emblem: '#dbeafe',
  },
  'royal-gold': {
    bg: 'linear-gradient(145deg,#1a1406,#0a0804)',
    border: '#d4af37',
    pattern: 'repeating-linear-gradient(60deg,rgba(212,175,55,.16) 0 1px,transparent 1px 7px),repeating-linear-gradient(-60deg,rgba(212,175,55,.16) 0 1px,transparent 1px 7px)',
    emblem: '#f7d77a',
  },
};

export function PlayingCard({ suit = 'spades', rank = 'A', faceDown = false, skin = 'classic', fourColor = false, width = 72, className, style }: PlayingCardProps) {
  const height = Math.round((width * 7) / 5);
  const radius = Math.round(width * 0.1);
  const base: CSSProperties = {
    width,
    height,
    borderRadius: radius,
    position: 'relative',
    flex: 'none',
    boxShadow: '0 1px 0 rgba(255,255,255,.35) inset, 0 10px 24px -8px rgba(0,0,0,.55), 0 2px 6px rgba(0,0,0,.25)',
    userSelect: 'none',
    ...style,
  };

  if (faceDown) {
    const b = BACKS[skin];
    return (
      <div className={className} style={{ ...base, background: b.bg, padding: Math.max(3, width * 0.06) }} aria-label="Карта рубашкой вверх" role="img">
        <div style={{ position: 'absolute', inset: Math.max(3, width * 0.06), borderRadius: radius * 0.7, border: `1px solid ${b.border}`, background: b.pattern, opacity: 0.95 }} />
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: b.emblem, fontSize: width * 0.34, fontWeight: 800, textShadow: '0 1px 6px rgba(0,0,0,.5)' }}>
          ♠
        </div>
      </div>
    );
  }

  const color = suitColor(suit, fourColor);
  const label = RANK_LABEL_RU[rank];
  const sym = SUIT_SYMBOL[suit];
  const corner = (rotate: boolean): CSSProperties => ({
    position: 'absolute',
    [rotate ? 'bottom' : 'top']: width * 0.06,
    [rotate ? 'right' : 'left']: width * 0.08,
    transform: rotate ? 'rotate(180deg)' : undefined,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    lineHeight: 1,
    fontWeight: 800,
    fontSize: width * 0.22,
    letterSpacing: rank === '10' ? -1 : 0,
  });

  return (
    <div
      className={className}
      style={{ ...base, background: 'linear-gradient(160deg,#ffffff 0%,#f6f3ea 100%)', color, border: '1px solid rgba(0,0,0,.08)' }}
      role="img"
      aria-label={`${label}${sym}`}
    >
      <div style={corner(false)}>
        <span>{label}</span>
        <span style={{ fontSize: width * 0.2 }}>{sym}</span>
      </div>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: width * 0.5 }}>{sym}</div>
      <div style={corner(true)}>
        <span>{label}</span>
        <span style={{ fontSize: width * 0.2 }}>{sym}</span>
      </div>
    </div>
  );
}
