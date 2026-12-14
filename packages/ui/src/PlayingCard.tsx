import { createContext, memo, useContext, useId, type CSSProperties, type ReactNode, type SVGProps } from 'react';
import { RANK_LABEL_RU, suitColor, type Rank, type Suit } from './cards';
import { EMBLEMS, STARFIELD, SUIT_PATH, type Emblem, type EmblemName } from './art';

export type CardBackSkin =
  | 'classic' | 'emerald' | 'arctic-blue' | 'sunset' | 'royal-gold'
  | 'samarkand' | 'sakura' | 'midnight' | 'neon' | 'obsidian'
  | 'dragon' | 'galaxy' | 'pharaoh' | 'aurora' | 'diamond' | 'king' | 'newyear' | 'navruz';

/** Face design of the card fronts (a cosmetic: each player sees their own). */
export type CardFaceTheme = 'face-classic' | 'face-newyear' | 'face-navruz' | 'face-royal';
/** The app sets this once from the player's settings; every PlayingCard below picks it up. */
export const CardFaceContext = createContext<CardFaceTheme>('face-classic');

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
  /** Overrides the face design from CardFaceContext (shop previews). */
  faceTheme?: CardFaceTheme;
}

/* All art is drawn in a 250×350 box (5:7) and scaled by the SVG viewBox. */
const W = 250;
const H = 350;
const CX = W / 2;
const CY = H / 2;

type Pattern =
  | 'lattice' | 'grid' | 'dots' | 'scales' | 'stars' | 'waves' | 'checker'
  | 'girih' | 'petals' | 'meander' | 'argyle' | 'rays' | 'damask' | 'snow' | 'suzani';

interface Back {
  /** Diagonal base gradient, light corner first. */
  bg: [string, string, string];
  /** Two soft colour clouds over the base (space-like skins). */
  nebula?: [string, string];
  nebulaOpacity?: number;
  frame: string;
  ink: string;
  ink2?: string;
  inkOpacity?: number;
  pattern: Pattern;
  emblem: EmblemName;
  /** Emblem and medallion ring: light, mid, dark. */
  metal: [string, string, string];
  glow?: string;
  /** Premium: moving light sweep + holographic foil (CSS classes defined by the app). */
  shine?: boolean;
}

const GOLD: [string, string, string] = ['#fff6c9', '#e6c14f', '#8a6d1d'];

const BACKS: Record<CardBackSkin, Back> = {
  classic: { bg: ['#a31f1f', '#5c0d0d', '#2a0404'], frame: '#f5e2c4', ink: '#ffd9c2', pattern: 'lattice', emblem: 'spade', metal: ['#fff5e0', '#f1d3a1', '#a67a3f'] },
  emerald: { bg: ['#0c8560', '#064e3b', '#02231a'], frame: '#a7f3d0', ink: '#8ff0c8', pattern: 'grid', emblem: 'club', metal: ['#f0fff8', '#a7f3d0', '#2f9a72'] },
  'arctic-blue': { bg: ['#2b5fc9', '#14307a', '#081537'], frame: '#c7defe', ink: '#cfe3ff', pattern: 'dots', emblem: 'snowflake', metal: ['#ffffff', '#dbeafe', '#7fa6e8'] },
  sunset: { bg: ['#fb923c', '#e11d48', '#4c0519'], frame: '#ffedd5', ink: '#fff1e0', inkOpacity: 0.22, pattern: 'rays', emblem: 'sun', metal: ['#fffbeb', '#fde68a', '#f59e0b'] },
  'royal-gold': { bg: ['#30260c', '#15110a', '#060503'], frame: '#d4af37', ink: '#d4af37', pattern: 'damask', emblem: 'crown', metal: GOLD, glow: 'rgba(212,175,55,.5)' },
  samarkand: { bg: ['#1194b4', '#0c5b75', '#05263a'], frame: '#fcd34d', ink: '#fcd34d', inkOpacity: 0.4, pattern: 'girih', emblem: 'star8', metal: GOLD },
  sakura: { bg: ['#fcd5e8', '#f472b6', '#8f1446'], frame: '#fff1f2', ink: '#ffffff', inkOpacity: 0.4, pattern: 'petals', emblem: 'flower', metal: ['#ffffff', '#ffe4ef', '#f08cbd'] },
  midnight: { bg: ['#3d389c', '#16134a', '#06051a'], frame: '#c7d2fe', ink: '#ffffff', inkOpacity: 0.7, pattern: 'stars', emblem: 'moon', metal: ['#ffffff', '#e0e7ff', '#8b93e8'], glow: 'rgba(129,140,248,.55)' },
  neon: { bg: ['#2a0f47', '#140822', '#05020c'], frame: '#22d3ee', ink: '#ec4899', ink2: '#22d3ee', inkOpacity: 0.45, pattern: 'lattice', emblem: 'bolt', metal: ['#ecfeff', '#67e8f9', '#c026d3'], glow: 'rgba(34,211,238,.6)' },
  obsidian: { bg: ['#3f3f46', '#18181b', '#040405'], frame: '#e5e7eb', ink: '#ffffff', inkOpacity: 0.09, pattern: 'checker', emblem: 'diamond', metal: ['#ffffff', '#d4d4d8', '#71717a'], glow: 'rgba(244,244,245,.25)' },
  dragon: { bg: ['#a11d1d', '#4a0b0b', '#140303'], frame: '#f59e0b', ink: '#f59e0b', inkOpacity: 0.38, pattern: 'scales', emblem: 'flame', metal: ['#fff7cc', '#fbbf24', '#b45309'], glow: 'rgba(245,158,11,.5)' },
  galaxy: { bg: ['#1a0f3d', '#0b0620', '#03020a'], nebula: ['#7c3aed', '#db2777'], frame: '#e9d5ff', ink: '#ffffff', inkOpacity: 0.85, pattern: 'stars', emblem: 'star4', metal: ['#ffffff', '#f5d0fe', '#c084fc'], glow: 'rgba(216,180,254,.6)' },
  pharaoh: { bg: ['#2750b0', '#172554', '#0a0f22'], frame: '#facc15', ink: '#facc15', pattern: 'meander', emblem: 'ankh', metal: ['#fffbe0', '#facc15', '#a16207'], glow: 'rgba(250,204,21,.45)' },
  aurora: { bg: ['#0f766e', '#3b1a7a', '#070b1c'], nebula: ['#34d399', '#a78bfa'], frame: '#a7f3d0', ink: '#a7f3d0', inkOpacity: 0.4, pattern: 'waves', emblem: 'burst', metal: ['#ffffff', '#a5f3fc', '#2dd4bf'], glow: 'rgba(94,234,212,.65)', shine: true },
  diamond: { bg: ['#106595', '#082f49', '#020617'], frame: '#bae6fd', ink: '#bae6fd', inkOpacity: 0.38, pattern: 'argyle', emblem: 'gem', metal: ['#ffffff', '#bae6fd', '#38bdf8'], glow: 'rgba(125,211,252,.7)', shine: true },
  king: { bg: ['#560c96', '#1e0638', '#080110'], frame: '#fcd34d', ink: '#fcd34d', inkOpacity: 0.4, pattern: 'damask', emblem: 'crown', metal: GOLD, glow: 'rgba(252,211,77,.65)', shine: true },
  newyear: { bg: ['#1f6b4a', '#0e3b2b', '#051a12'], nebula: ['#b91c1c', '#1d4ed8'], frame: '#f8fafc', ink: '#ffffff', ink2: '#fca5a5', inkOpacity: 0.55, pattern: 'snow', emblem: 'tree', nebulaOpacity: 0.4, metal: ['#fffbe8', '#f5c542', '#b45309'], glow: 'rgba(253,224,71,.55)', shine: true },
  navruz: { bg: ['#2f9e5b', '#146c43', '#073b22'], nebula: ['#f472b6', '#facc15'], frame: '#fde68a', ink: '#fde68a', ink2: '#f9a8d4', inkOpacity: 0.45, pattern: 'suzani', emblem: 'tulip', nebulaOpacity: 0.4, metal: ['#fff1f6', '#f472b6', '#9d174d'], glow: 'rgba(249,168,212,.55)', shine: true },
};

interface FaceTheme {
  paper: [string, string];
  /** Inner frame line: colour and width; optional second line inside it. */
  frame: [string, number, number];
  frame2?: string;
  /** Small ornament at the top and bottom edge. */
  ornament?: EmblemName;
  ornamentFill?: string;
  court: Record<'J' | 'Q' | 'K', [string, string]>;
  /** Ornaments around the ace ring. */
  aceMark: EmblemName;
  aceRing: string;
}

const FACES: Record<CardFaceTheme, FaceTheme> = {
  'face-classic': {
    paper: ['#fffefa', '#f2ecdd'], frame: ['#b08d4a', 0.22, 1.5],
    court: { K: ['#fdf4da', '#eed28c'], Q: ['#fdeef3', '#f2bfd0'], J: ['#edf4fd', '#b9d1f0'] },
    aceMark: 'star4', aceRing: 'gold',
  },
  'face-newyear': {
    paper: ['#fbfdff', '#e4eefb'], frame: ['#b91c1c', 0.75, 2], frame2: '#15803d',
    ornament: 'snowflake', ornamentFill: '#60a5fa',
    court: { K: ['#fff0f0', '#f6b4b4'], Q: ['#eefaf0', '#a9dcb2'], J: ['#eef6ff', '#b4d2f4'] },
    aceMark: 'snowflake', aceRing: '#b91c1c',
  },
  'face-navruz': {
    paper: ['#fffdf3', '#f4ead0'], frame: ['#15803d', 0.75, 2], frame2: '#d4a017',
    ornament: 'tulip', ornamentFill: '#db2777',
    court: { K: ['#fbf6dc', '#e9d68a'], Q: ['#fff0f6', '#f7b9d2'], J: ['#eefbf0', '#a7dcb4'] },
    aceMark: 'tulip', aceRing: '#15803d',
  },
  'face-royal': {
    paper: ['#fffaf0', '#f1e4c4'], frame: ['url(#GOLD)', 1, 4], frame2: '#1a1405',
    ornament: 'crown', ornamentFill: 'url(#GOLD)',
    court: { K: ['#fbefc8', '#e2bd5a'], Q: ['#fbefc8', '#e2bd5a'], J: ['#fbefc8', '#e2bd5a'] },
    aceMark: 'crown', aceRing: 'gold',
  },
};

/* ---------- helpers ---------- */

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (s: number) => {
    const c = (n >> s) & 255;
    const v = amt >= 0 ? c + (255 - c) * amt : c * (1 + amt);
    return Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  };
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

/** A 100×100 shape placed with its centre at (x, y) and a given size. */
function Shape({ d, x, y, size, flip, ...rest }: { d: string; x: number; y: number; size: number; flip?: boolean } & Omit<SVGProps<SVGPathElement>, "x" | "y">) {
  const s = size / 100;
  const t = `translate(${x - size / 2} ${y - size / 2}) scale(${s})${flip ? ' rotate(180 50 50)' : ''}`;
  return <path d={d} transform={t} {...rest} />;
}

const INDEX_FONT = "'Noto Serif','Times New Roman','Liberation Serif',Georgia,serif";

/* ---------- face ---------- */

/** Pip centres for 6–10 (y > CY is drawn upside down, like a printed deck). */
const L = 84, C = 125, R = 166, T = 80, B = 270;
const r4 = (i: number) => T + ((B - T) * i) / 3;
const PIPS: Record<string, [number, number][]> = {
  '6': [[L, T], [R, T], [L, CY], [R, CY], [L, B], [R, B]],
  '7': [[L, T], [R, T], [C, (T + CY) / 2], [L, CY], [R, CY], [L, B], [R, B]],
  '8': [[L, T], [R, T], [C, (T + CY) / 2], [L, CY], [R, CY], [C, (CY + B) / 2], [L, B], [R, B]],
  '9': [[L, r4(0)], [R, r4(0)], [L, r4(1)], [R, r4(1)], [C, CY], [L, r4(2)], [R, r4(2)], [L, r4(3)], [R, r4(3)]],
  '10': [[L, r4(0)], [R, r4(0)], [C, (r4(0) + r4(1)) / 2], [L, r4(1)], [R, r4(1)], [L, r4(2)], [R, r4(2)], [C, (r4(2) + r4(3)) / 2], [L, r4(3)], [R, r4(3)]],
};

const COURT: Record<'J' | 'Q' | 'K', { tint: [string, string]; hat: EmblemName }> = {
  K: { tint: ['#fdf4da', '#eed28c'], hat: 'crown' },
  Q: { tint: ['#fdeef3', '#f2bfd0'], hat: 'tiara' },
  J: { tint: ['#edf4fd', '#b9d1f0'], hat: 'cap' },
};

function Index({ label, suitD, fill, compact }: { label: string; suitD: string; fill: string; compact: boolean }) {
  const ten = label === '10';
  const fs = compact ? 74 : ten ? 47 : 54;
  const x = compact ? 44 : 30;
  return (
    <g>
      <text
        x={x}
        y={compact ? 84 : 62}
        textAnchor="middle"
        fontFamily={INDEX_FONT}
        fontWeight={700}
        fontSize={fs}
        fill={fill}
        {...(ten ? { textLength: compact ? 74 : 50, lengthAdjust: 'spacingAndGlyphs' as const } : {})}
      >
        {label}
      </text>
      <Shape d={suitD} x={x} y={compact ? 122 : 88} size={compact ? 46 : 30} fill={fill} />
    </g>
  );
}

function Face({ suit, rank, fourColor, width, id, theme }: { suit: Suit; rank: Rank; fourColor: boolean; width: number; id: string; theme: CardFaceTheme }) {
  const t = FACES[theme] ?? FACES['face-classic'];
  const base = suitColor(suit, fourColor);
  const ink = `url(#${id}i)`;
  const gold = `url(#${id}g)`;
  const paint = (c: string) => (c === 'gold' || c === 'url(#GOLD)' ? gold : c);
  const d = SUIT_PATH[suit];
  const label = RANK_LABEL_RU[rank];
  const compact = width < 46;
  const court = rank === 'J' || rank === 'Q' || rank === 'K' ? { ...COURT[rank], tint: t.court[rank] } : null;

  let body: ReactNode = null;
  if (compact) {
    body = <Shape d={d} x={150} y={236} size={128} fill={ink} />;
  } else if (rank === 'A') {
    body = (
      <g>
        <circle cx={CX} cy={CY} r={76} fill="none" stroke={paint(t.aceRing)} strokeWidth={2} />
        <circle cx={CX} cy={CY} r={67} fill="none" stroke={base} strokeOpacity={0.3} strokeWidth={3} strokeDasharray="0.5 7" strokeLinecap="round" />
        {[[CX, CY - 76], [CX, CY + 76], [CX - 76, CY], [CX + 76, CY]].map(([x, y], i) => (
          (EMBLEMS[t.aceMark] as Emblem).stroke
            ? <Shape key={i} d={EMBLEMS[t.aceMark].d} x={x!} y={y!} size={18} fill="none" stroke={t.ornamentFill ?? gold} strokeWidth={9} strokeLinecap="round" />
            : <Shape key={i} d={EMBLEMS[t.aceMark].d} x={x!} y={y!} size={t.aceMark === 'star4' ? 16 : 20} fill={t.aceMark === 'star4' || t.aceMark === 'crown' ? gold : paint(t.ornamentFill ?? 'gold')} />
        ))}
        <Shape d={d} x={CX} y={CY + 2} size={suit === 'spades' ? 104 : 96} fill={ink} />
      </g>
    );
  } else if (court) {
    const half = (flip: boolean) => (
      <g transform={flip ? `rotate(180 ${CX} ${CY})` : undefined}>
        <Shape d={d} x={CX} y={108} size={104} fill={base} opacity={0.07} />
        <Shape d={EMBLEMS[court.hat].d} x={CX} y={80} size={50} fill={gold} stroke="#6b4a0c" strokeWidth={2.4} strokeLinejoin="round" />
        {(EMBLEMS[court.hat] as Emblem).detail && (
          <Shape d={(EMBLEMS[court.hat] as Emblem).detail!} x={CX} y={80} size={50} fill="none" stroke="#6b4a0c" strokeWidth={3} strokeLinecap="round" />
        )}
        <text x={CX} y={142} textAnchor="middle" fontFamily={INDEX_FONT} fontWeight={700} fontSize={44} fill={ink}>
          {label}
        </text>
        <Shape d={d} x={92} y={128} size={15} fill={ink} />
        <Shape d={d} x={158} y={128} size={15} fill={ink} />
      </g>
    );
    body = (
      <g>
        <rect x={60} y={44} width={130} height={262} rx={12} fill={`url(#${id}t)`} stroke={base} strokeWidth={2.5} />
        <rect x={66} y={50} width={118} height={250} rx={8} fill="none" stroke={gold} strokeWidth={1.4} />
        {half(false)}
        {half(true)}
        <path d={`M66 ${CY}H105M145 ${CY}H184`} stroke={gold} strokeWidth={1.6} />
        <circle cx={CX} cy={CY} r={18} fill="#fffdf6" stroke={gold} strokeWidth={2.6} />
        <Shape d={d} x={CX} y={CY} size={21} fill={ink} />
        {[[73, 57], [177, 57], [73, 293], [177, 293]].map(([x, y], i) => (
          <Shape key={i} d={SUIT_PATH.diamonds} x={x!} y={y!} size={9} fill={gold} />
        ))}
      </g>
    );
  } else {
    body = (
      <g>
        {(PIPS[rank] ?? []).map(([x, y], i) => (
          <Shape key={i} d={d} x={x} y={y} size={44} fill={ink} flip={y > CY + 1} />
        ))}
      </g>
    );
  }

  return (
    <>
      <defs>
        <linearGradient id={`${id}p`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor={t.paper[0]} />
          <stop offset="1" stopColor={t.paper[1]} />
        </linearGradient>
        <linearGradient id={`${id}i`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={shade(base, 0.22)} />
          <stop offset="1" stopColor={shade(base, -0.28)} />
        </linearGradient>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor="#fff3c4" />
          <stop offset="0.5" stopColor="#dcae35" />
          <stop offset="1" stopColor="#8a6216" />
        </linearGradient>
        {court && (
          <linearGradient id={`${id}t`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={court.tint[0]} />
            <stop offset="0.5" stopColor={court.tint[1]} />
            <stop offset="1" stopColor={court.tint[0]} />
          </linearGradient>
        )}
      </defs>
      <rect width={W} height={H} fill={`url(#${id}p)`} />
      <rect x={7} y={7} width={W - 14} height={H - 14} rx={17} fill="none" stroke={paint(t.frame[0])} strokeOpacity={t.frame[1]} strokeWidth={t.frame[2]} />
      {t.frame2 && !compact && <rect x={13} y={13} width={W - 26} height={H - 26} rx={12} fill="none" stroke={t.frame2} strokeOpacity={0.55} strokeWidth={1.2} />}
      {t.ornament && !compact && [24, H - 24].map((y, i) => {
        const e = EMBLEMS[t.ornament!] as Emblem;
        return e.stroke
          ? <Shape key={i} d={e.d} x={CX} y={y} size={20} fill="none" stroke={paint(t.ornamentFill ?? 'gold')} strokeWidth={9} strokeLinecap="round" flip={i === 1} />
          : <Shape key={i} d={e.d} x={CX} y={y} size={22} fill={paint(t.ornamentFill ?? 'gold')} flip={i === 1} />;
      })}
      {body}
      <Index label={label} suitD={d} fill={ink} compact={compact} />
      {!compact && (
        <g transform={`rotate(180 ${CX} ${CY})`}>
          <Index label={label} suitD={d} fill={ink} compact={false} />
        </g>
      )}
    </>
  );
}

/* ---------- back ---------- */

function PatternTile({ b, id }: { b: Back; id: string }) {
  const ink = b.ink;
  const ink2 = b.ink2 ?? b.ink;
  const tile = (w: number, h: number, children: ReactNode) => (
    <pattern id={id} width={w} height={h} patternUnits="userSpaceOnUse" x={20} y={20}>
      {children}
    </pattern>
  );
  switch (b.pattern) {
    case 'lattice':
      return tile(18, 18, <>
        <path d="M0 0L18 18M18 0L0 18" stroke={ink} strokeWidth={1.1} />
        <circle cx={9} cy={9} r={2} fill={ink2} />
      </>);
    case 'grid':
      return tile(11, 11, <>
        <path d="M0 .5H11M.5 0V11" stroke={ink} strokeWidth={0.8} />
        <circle cx={6} cy={6} r={1.1} fill={ink} />
      </>);
    case 'dots':
      return tile(14, 14, <>
        <circle cx={7} cy={7} r={2} fill={ink} />
        {[[0, 0], [14, 0], [0, 14], [14, 14]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={1} fill={ink} />)}
      </>);
    case 'scales':
      return tile(20, 14, <path d="M0 14A10 10 0 0 1 20 14M-10 7A10 10 0 0 1 10 7M10 7A10 10 0 0 1 30 7" fill="none" stroke={ink} strokeWidth={1.4} />);
    case 'stars':
      return tile(60, 60, <>{STARFIELD.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={i % 3 ? ink : ink2} />)}</>);
    case 'waves':
      return tile(40, 14, <>
        <path d="M0 7Q10 0 20 7T40 7" fill="none" stroke={ink} strokeWidth={1.4} />
        <path d="M0 14Q10 7 20 14T40 14" fill="none" stroke={ink} strokeWidth={0.7} />
      </>);
    case 'checker':
      return tile(16, 16, <path d="M0 0H8V8H0ZM8 8H16V16H8Z" fill={ink} />);
    case 'girih':
      return tile(30, 30, <>
        <Shape d={EMBLEMS.star8.d} x={15} y={15} size={24} fill="none" stroke={ink} strokeWidth={5} />
        {[[0, 0], [30, 0], [0, 30], [30, 30]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={2.4} fill={ink} />)}
      </>);
    case 'petals':
      return tile(26, 26, <>
        <Shape d={EMBLEMS.flower.d} x={13} y={13} size={11} fill={ink} />
        {[[0, 0], [26, 0], [0, 26], [26, 26]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={1.4} fill={ink} />)}
      </>);
    case 'meander':
      return tile(20, 20, <path d="M0 18H18V2H4V14H14V6H8V10" fill="none" stroke={ink} strokeWidth={1.3} />);
    case 'argyle':
      return tile(20, 28, <>
        <path d="M10 0L20 14L10 28L0 14Z" fill={ink} fillOpacity={0.18} stroke={ink} strokeWidth={0.9} />
        <circle cx={10} cy={14} r={1.3} fill={ink} />
      </>);
    case 'damask':
      return tile(24, 24, <>
        <path d="M0 0L24 24M24 0L0 24" stroke={ink} strokeWidth={0.6} />
        <Shape d={SUIT_PATH.diamonds} x={12} y={12} size={9} fill={ink} />
        {[[0, 0], [24, 0], [0, 24], [24, 24]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={2.2} fill={ink2} />)}
      </>);
    case 'snow':
      return tile(34, 34, <>
        <Shape d={EMBLEMS.snowflake.d} x={9} y={9} size={13} fill="none" stroke={ink} strokeWidth={8} strokeLinecap="round" />
        <Shape d={EMBLEMS.snowflake.d} x={26} y={26} size={8} fill="none" stroke={ink} strokeWidth={9} strokeLinecap="round" />
        <circle cx={26} cy={8} r={1.4} fill={ink2} />
        <circle cx={8} cy={26} r={1.1} fill={ink} />
      </>);
    case 'suzani':
      return tile(36, 36, <>
        <circle cx={18} cy={18} r={9} fill="none" stroke={ink} strokeWidth={1.4} />
        <circle cx={18} cy={18} r={4} fill={ink2} />
        <Shape d={EMBLEMS.flower.d} x={0} y={0} size={12} fill={ink} />
        <Shape d={EMBLEMS.flower.d} x={36} y={0} size={12} fill={ink} />
        <Shape d={EMBLEMS.flower.d} x={0} y={36} size={12} fill={ink} />
        <Shape d={EMBLEMS.flower.d} x={36} y={36} size={12} fill={ink} />
      </>);
    case 'rays':
      return null;
  }
}

function BackArt({ skin, id }: { skin: CardBackSkin; id: string }) {
  const b = BACKS[skin] ?? BACKS.classic;
  const e: Emblem = EMBLEMS[b.emblem];
  const metal = `url(#${id}m)`;
  const area = { x: 20, y: 20, width: W - 40, height: H - 40, rx: 10 };
  const emblem = (props: Omit<SVGProps<SVGPathElement>, "x" | "y">) => <Shape d={e.d} x={CX} y={CY} size={64} fillRule={e.evenOdd ? 'evenodd' : undefined} {...props} />;
  return (
    <>
      <defs>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={b.bg[0]} />
          <stop offset="0.55" stopColor={b.bg[1]} />
          <stop offset="1" stopColor={b.bg[2]} />
        </linearGradient>
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor={b.metal[0]} />
          <stop offset="0.5" stopColor={b.metal[1]} />
          <stop offset="1" stopColor={b.metal[2]} />
        </linearGradient>
        <radialGradient id={`${id}d`} cx="0.42" cy="0.36" r="0.75">
          <stop offset="0" stopColor={b.bg[0]} />
          <stop offset="1" stopColor={b.bg[2]} />
        </radialGradient>
        <radialGradient id={`${id}v`} cx="0.5" cy="0.5" r="0.7">
          <stop offset="0.55" stopColor="#000" stopOpacity={0} />
          <stop offset="1" stopColor="#000" stopOpacity={0.45} />
        </radialGradient>
        {b.glow && (
          <radialGradient id={`${id}h`}>
            <stop offset="0" stopColor={b.glow} />
            <stop offset="1" stopColor={b.glow} stopOpacity={0} />
          </radialGradient>
        )}
        {b.nebula && b.nebula.map((c, i) => (
          <radialGradient key={i} id={`${id}n${i}`}>
            <stop offset="0" stopColor={c} stopOpacity={b.nebulaOpacity ?? 0.85} />
            <stop offset="1" stopColor={c} stopOpacity={0} />
          </radialGradient>
        ))}
        <clipPath id={`${id}c`}>
          <rect {...area} />
        </clipPath>
        <PatternTile b={b} id={`${id}t`} />
      </defs>
      <rect width={W} height={H} fill={`url(#${id}b)`} />
      {b.nebula && (
        <>
          <ellipse cx={70} cy={95} rx={150} ry={120} fill={`url(#${id}n0)`} />
          <ellipse cx={195} cy={265} rx={140} ry={120} fill={`url(#${id}n1)`} />
        </>
      )}
      <g clipPath={`url(#${id}c)`} opacity={b.inkOpacity ?? 0.32}>
        {b.pattern === 'rays' ? (
          <path
            d={Array.from({ length: 36 }, (_, i) => {
              const a = (i * 10 * Math.PI) / 180;
              const a2 = a + 0.06;
              return `M${CX} ${CY}L${CX + 400 * Math.cos(a)} ${CY + 400 * Math.sin(a)}L${CX + 400 * Math.cos(a2)} ${CY + 400 * Math.sin(a2)}Z`;
            }).join('')}
            fill={b.ink}
          />
        ) : (
          <rect {...area} fill={`url(#${id}t)`} />
        )}
      </g>
      <rect {...area} fill={`url(#${id}v)`} />
      <rect x={12} y={12} width={W - 24} height={H - 24} rx={15} fill="none" stroke={metal} strokeWidth={3.5} />
      <rect {...area} fill="none" stroke={b.frame} strokeOpacity={0.55} strokeWidth={1.2} />
      {[[36, 36], [W - 36, 36], [36, H - 36], [W - 36, H - 36]].map(([x, y], i) => (
        <Shape key={i} d={EMBLEMS.star4.d} x={x!} y={y!} size={18} fill={metal} />
      ))}
      <path d={`M${CX} 40V${CY - 72}M${CX} ${CY + 72}V${H - 40}`} stroke={b.frame} strokeOpacity={0.45} strokeWidth={1.2} />
      <Shape d={SUIT_PATH.diamonds} x={CX} y={CY - 84} size={14} fill={metal} />
      <Shape d={SUIT_PATH.diamonds} x={CX} y={CY + 84} size={14} fill={metal} />
      {b.glow && <circle cx={CX} cy={CY} r={108} fill={`url(#${id}h)`} />}
      <circle cx={CX} cy={CY} r={56} fill={`url(#${id}d)`} stroke={metal} strokeWidth={4.5} />
      <circle cx={CX} cy={CY} r={48} fill="none" stroke={b.frame} strokeOpacity={0.5} strokeWidth={1.2} strokeDasharray="1 4.5" strokeLinecap="round" />
      {e.stroke ? (
        emblem({ fill: 'none', stroke: metal, strokeWidth: 9, strokeLinecap: 'round' })
      ) : (
        <>
          <g transform="translate(0 3)">{emblem({ fill: '#000', opacity: 0.35 })}</g>
          {emblem({ fill: metal })}
          {e.detail && <Shape d={e.detail} x={CX} y={CY} size={64} fill="none" stroke={b.metal[2]} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />}
        </>
      )}
    </>
  );
}

/* ---------- card ---------- */

function PlayingCardInner({ suit = 'spades', rank = 'A', faceDown = false, skin = 'classic', fourColor = false, width = 72, className, style, faceTheme }: PlayingCardProps) {
  const id = 'c' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const theme = useContext(CardFaceContext);
  const height = Math.round((width * 7) / 5);
  const radius = Math.max(4, Math.round(width * 0.085));
  const b = faceDown ? BACKS[skin] ?? BACKS.classic : null;
  const label = RANK_LABEL_RU[rank];
  return (
    <div
      className={className}
      role="img"
      aria-label={faceDown ? 'Карта рубашкой вверх' : `${label}${{ spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' }[suit]}`}
      style={{
        width,
        height,
        borderRadius: radius,
        position: 'relative',
        flex: 'none',
        overflow: 'hidden',
        userSelect: 'none',
        background: faceDown ? b!.bg[1] : '#fbf8f0',
        boxShadow: faceDown
          ? `0 0 0 1px rgba(0,0,0,.35), 0 10px 22px -8px rgba(0,0,0,.6), 0 2px 5px rgba(0,0,0,.3)${b!.glow ? `, 0 0 ${Math.round(width * 0.16)}px -${Math.round(width * 0.06)}px ${b!.glow}` : ''}`
          : '0 0 0 1px rgba(60,45,20,.16), 0 10px 22px -8px rgba(0,0,0,.55), 0 2px 5px rgba(0,0,0,.22)',
        ...style,
      }}
    >
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" style={{ display: 'block' }} aria-hidden>
        {faceDown ? <BackArt skin={skin} id={id} /> : <Face suit={suit} rank={rank} fourColor={fourColor} width={width} id={id} theme={faceTheme ?? theme} />}
      </svg>
      {/* Gloss: a soft light from the top-left, like a laminated card. */}
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', borderRadius: radius, background: 'linear-gradient(155deg,rgba(255,255,255,.22) 0%,rgba(255,255,255,0) 38%,rgba(0,0,0,0) 70%,rgba(0,0,0,.06) 100%)' }} />
      {!faceDown && (faceTheme ?? theme) === 'face-royal' && <div className="ca-back-shine" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0.5 }} />}
      {b?.shine && (
        <>
          <div className="ca-foil" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
          <div className="ca-back-shine" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
        </>
      )}
    </div>
  );
}

export const PlayingCard = memo(PlayingCardInner);
