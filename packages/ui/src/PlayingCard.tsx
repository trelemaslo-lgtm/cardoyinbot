import type { CSSProperties } from 'react';
import { RANK_LABEL_RU, SUIT_SYMBOL, suitColor, type Rank, type Suit } from './cards';

export type CardBackSkin =
  | 'classic' | 'emerald' | 'arctic-blue' | 'sunset' | 'royal-gold'
  | 'samarkand' | 'sakura' | 'midnight' | 'neon' | 'obsidian'
  | 'dragon' | 'galaxy' | 'pharaoh' | 'aurora' | 'diamond' | 'king';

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

/** `shine`: premium backs get a moving light sweep (CSS class `ca-back-shine`, defined by the app). */
const BACKS: Record<CardBackSkin, { bg: string; border: string; pattern: string; emblem: string; symbol: string; glow?: string; shine?: boolean }> = {
  classic: {
    bg: 'linear-gradient(145deg,#7f1d1d,#450a0a)',
    border: '#fca5a5',
    pattern: 'repeating-linear-gradient(45deg,rgba(255,255,255,.08) 0 2px,transparent 2px 8px),repeating-linear-gradient(-45deg,rgba(255,255,255,.08) 0 2px,transparent 2px 8px)',
    emblem: '#fecaca',
    symbol: '♠',
  },
  emerald: {
    bg: 'linear-gradient(145deg,#065f46,#022c22)',
    border: '#6ee7b7',
    pattern: 'repeating-linear-gradient(90deg,rgba(110,231,183,.12) 0 1px,transparent 1px 6px),repeating-linear-gradient(0deg,rgba(110,231,183,.12) 0 1px,transparent 1px 6px)',
    emblem: '#a7f3d0',
    symbol: '♣',
  },
  'arctic-blue': {
    bg: 'linear-gradient(145deg,#1e3a8a,#0c1a4b)',
    border: '#93c5fd',
    pattern: 'radial-gradient(circle at 50% 50%,rgba(147,197,253,.18) 0 2px,transparent 3px) 0 0/10px 10px',
    emblem: '#dbeafe',
    symbol: '❄',
  },
  sunset: {
    bg: 'linear-gradient(160deg,#f97316 0%,#be123c 55%,#4c0519 100%)',
    border: '#fed7aa',
    pattern: 'repeating-radial-gradient(circle at 50% 110%,rgba(255,237,213,.16) 0 2px,transparent 2px 9px)',
    emblem: '#ffedd5',
    symbol: '☀',
  },
  'royal-gold': {
    bg: 'linear-gradient(145deg,#1a1406,#0a0804)',
    border: '#d4af37',
    pattern: 'repeating-linear-gradient(60deg,rgba(212,175,55,.16) 0 1px,transparent 1px 7px),repeating-linear-gradient(-60deg,rgba(212,175,55,.16) 0 1px,transparent 1px 7px)',
    emblem: '#f7d77a',
    symbol: '♛',
    glow: 'rgba(212,175,55,.45)',
  },
  samarkand: {
    bg: 'linear-gradient(145deg,#0e7490,#164e63 60%,#082f49)',
    border: '#fcd34d',
    pattern:
      'radial-gradient(circle at 50% 50%,transparent 0 5px,rgba(252,211,77,.28) 5px 6px,transparent 6px) 0 0/14px 14px,radial-gradient(circle at 50% 50%,rgba(255,255,255,.14) 0 2px,transparent 2px) 7px 7px/14px 14px',
    emblem: '#fde68a',
    symbol: '✦',
  },
  sakura: {
    bg: 'linear-gradient(150deg,#fbcfe8,#f472b6 55%,#9d174d)',
    border: '#fff1f2',
    pattern: 'radial-gradient(circle at 30% 30%,rgba(255,255,255,.35) 0 2px,transparent 3px) 0 0/12px 12px,radial-gradient(circle at 70% 70%,rgba(255,255,255,.22) 0 1.5px,transparent 2.5px) 0 0/9px 9px',
    emblem: '#fff1f2',
    symbol: '❀',
  },
  midnight: {
    bg: 'radial-gradient(120% 90% at 50% 20%,#312e81,#0b0a2a 70%)',
    border: '#c7d2fe',
    pattern: 'radial-gradient(circle,rgba(255,255,255,.55) 0 .8px,transparent 1.2px) 0 0/11px 13px,radial-gradient(circle,rgba(199,210,254,.35) 0 .6px,transparent 1px) 5px 6px/17px 15px',
    emblem: '#e0e7ff',
    symbol: '☾',
    glow: 'rgba(129,140,248,.45)',
  },
  neon: {
    bg: 'linear-gradient(145deg,#0f0a1f,#1e0b33)',
    border: '#22d3ee',
    pattern: 'repeating-linear-gradient(45deg,rgba(236,72,153,.28) 0 1px,transparent 1px 8px),repeating-linear-gradient(-45deg,rgba(34,211,238,.28) 0 1px,transparent 1px 8px)',
    emblem: '#f0abfc',
    symbol: '⚡',
    glow: 'rgba(34,211,238,.55)',
  },
  obsidian: {
    bg: 'linear-gradient(145deg,#27272a,#09090b)',
    border: '#e5e7eb',
    pattern: 'conic-gradient(from 45deg,rgba(255,255,255,.07) 0 25%,transparent 0 50%,rgba(255,255,255,.07) 0 75%,transparent 0) 0 0/12px 12px',
    emblem: '#f4f4f5',
    symbol: '◆',
    glow: 'rgba(244,244,245,.3)',
  },
  dragon: {
    bg: 'linear-gradient(150deg,#7f1d1d,#3b0a0a 55%,#140404)',
    border: '#f59e0b',
    pattern: 'radial-gradient(circle at 50% 100%,transparent 0 4px,rgba(245,158,11,.32) 4px 5px,transparent 5px) 0 0/10px 7px',
    emblem: '#fbbf24',
    symbol: '🐉',
    glow: 'rgba(245,158,11,.4)',
  },
  galaxy: {
    bg: 'radial-gradient(80% 60% at 30% 30%,#7c3aed 0%,transparent 60%),radial-gradient(70% 60% at 75% 75%,#db2777 0%,transparent 60%),#0b0620',
    border: '#e9d5ff',
    pattern: 'radial-gradient(circle,rgba(255,255,255,.7) 0 .7px,transparent 1.1px) 0 0/9px 11px,radial-gradient(circle,rgba(255,255,255,.4) 0 .5px,transparent .9px) 4px 5px/13px 7px',
    emblem: '#f5d0fe',
    symbol: '✧',
    glow: 'rgba(216,180,254,.5)',
  },
  pharaoh: {
    bg: 'linear-gradient(160deg,#1e3a8a,#172554 60%,#0b1020)',
    border: '#facc15',
    pattern: 'repeating-linear-gradient(0deg,rgba(250,204,21,.22) 0 1px,transparent 1px 7px),repeating-linear-gradient(90deg,rgba(250,204,21,.12) 0 1px,transparent 1px 14px)',
    emblem: '#fde047',
    symbol: '☥',
    glow: 'rgba(250,204,21,.45)',
  },
  aurora: {
    bg: 'linear-gradient(170deg,#064e3b 0%,#0f766e 30%,#4c1d95 70%,#0b1020 100%)',
    border: '#a7f3d0',
    pattern: 'repeating-linear-gradient(115deg,rgba(167,243,208,.16) 0 3px,transparent 3px 11px)',
    emblem: '#ecfeff',
    symbol: '✺',
    glow: 'rgba(94,234,212,.6)',
    shine: true,
  },
  diamond: {
    bg: 'linear-gradient(145deg,#0c4a6e,#082f49 55%,#020617)',
    border: '#bae6fd',
    pattern: 'conic-gradient(from 45deg,rgba(186,230,253,.22) 0 25%,transparent 0 50%,rgba(186,230,253,.1) 0 75%,transparent 0) 0 0/10px 10px',
    emblem: '#e0f2fe',
    symbol: '💎',
    glow: 'rgba(125,211,252,.65)',
    shine: true,
  },
  king: {
    bg: 'linear-gradient(145deg,#3b0764,#1e0638 55%,#0a0214)',
    border: '#fcd34d',
    pattern: 'repeating-linear-gradient(45deg,rgba(252,211,77,.22) 0 1px,transparent 1px 6px),repeating-linear-gradient(-45deg,rgba(252,211,77,.22) 0 1px,transparent 1px 6px)',
    emblem: '#fde68a',
    symbol: '👑',
    glow: 'rgba(252,211,77,.6)',
    shine: true,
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
    const b = BACKS[skin] ?? BACKS.classic;
    return (
      <div className={className} style={{ ...base, background: b.bg, padding: Math.max(3, width * 0.06) }} aria-label="Карта рубашкой вверх" role="img">
        <div style={{ position: 'absolute', inset: Math.max(3, width * 0.06), borderRadius: radius * 0.7, border: `1px solid ${b.border}`, background: b.pattern, opacity: 0.95, boxShadow: b.glow ? `inset 0 0 ${width * 0.18}px ${b.glow}` : undefined }} />
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: b.emblem, fontSize: width * 0.34, fontWeight: 800, textShadow: b.glow ? `0 0 ${width * 0.12}px ${b.glow}, 0 1px 6px rgba(0,0,0,.5)` : '0 1px 6px rgba(0,0,0,.5)' }}>
          {b.symbol}
        </div>
        {b.shine && <div className="ca-back-shine" style={{ position: 'absolute', inset: 0, borderRadius: radius, overflow: 'hidden', pointerEvents: 'none' }} />}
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
