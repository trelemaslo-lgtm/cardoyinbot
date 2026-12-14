/**
 * Vector art for the cards. Every shape is drawn in a 100×100 box centred on (50, 50) and placed with
 * `translate/scale` by the card. Paths instead of the ♠♥♦♣ text glyphs: glyphs fall back to emoji on some
 * phones and render with a different weight on every system font.
 */
import type { Suit } from './cards';

const circle = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

const f = (n: number) => Math.round(n * 100) / 100;

export const SUIT_PATH: Record<Suit, string> = {
  hearts:
    'M50 91C47 87 6 63 6 33C6 17 18 7 30 7C40 7 47 13 50 21C53 13 60 7 70 7C82 7 94 17 94 33C94 63 53 87 50 91Z',
  diamonds: 'M50 3C60 20 74 36 89 50C74 64 60 80 50 97C40 80 26 64 11 50C26 36 40 20 50 3Z',
  spades:
    'M50 4C58 20 92 36 92 61C92 75 82 83 71 83C63 83 57 79 54 73C55 83 59 90 67 95H33C41 90 45 83 46 73C43 79 37 83 29 83C18 83 8 75 8 61C8 36 42 20 50 4Z',
  clubs:
    circle(50, 27, 19) +
    circle(26, 59, 19) +
    circle(74, 59, 19) +
    circle(50, 52, 12) +
    'M46 58C46 76 42 87 32 95H68C58 87 54 76 54 58Z',
};

function star(points: number, outer: number, inner: number, rot = -90): string {
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = ((rot + (i * 180) / points) * Math.PI) / 180;
    d += `${i ? 'L' : 'M'}${f(50 + r * Math.cos(a))} ${f(50 + r * Math.sin(a))}`;
  }
  return d + 'Z';
}

function sun(): string {
  let d = circle(50, 50, 19);
  for (let i = 0; i < 12; i++) {
    const a = (i * 30 * Math.PI) / 180;
    const p = (r: number, da: number) => `${f(50 + r * Math.cos(a + da))} ${f(50 + r * Math.sin(a + da))}`;
    d += `M${p(25, -0.17)}L${p(47, 0)}L${p(25, 0.17)}Z`;
  }
  return d;
}

function flower(): string {
  let d = '';
  for (let i = 0; i < 5; i++) {
    const a = ((-90 + i * 72) * Math.PI) / 180;
    d += circle(f(50 + 22 * Math.cos(a)), f(50 + 22 * Math.sin(a)), 17);
  }
  return d;
}

function snowflake(): string {
  let d = '';
  for (let i = 0; i < 6; i++) {
    const a = ((i * 60 - 90) * Math.PI) / 180;
    const pt = (r: number, da = 0) => `${f(50 + r * Math.cos(a + da))} ${f(50 + r * Math.sin(a + da))}`;
    d += `M50 50L${pt(44)}M${pt(27)}L${pt(39, 0.42)}M${pt(27)}L${pt(39, -0.42)}`;
  }
  return d;
}

export interface Emblem {
  d: string;
  /** Drawn as a line (no fill). */
  stroke?: boolean;
  /** Extra detail lines drawn on top in a darker ink. */
  detail?: string;
  evenOdd?: boolean;
}

export const EMBLEMS = {
  spade: { d: SUIT_PATH.spades },
  club: { d: SUIT_PATH.clubs },
  heart: { d: SUIT_PATH.hearts },
  diamond: { d: SUIT_PATH.diamonds },
  crown: {
    d: 'M10 80L15 36L33 58L50 24L67 58L85 36L90 80Z M11 85H89V93H11Z' + circle(15, 31, 6) + circle(50, 18, 7) + circle(85, 31, 6),
    detail: 'M24 72H76',
  },
  tiara: {
    d: 'M12 84Q50 66 88 84L83 52Q71 62 62 50L50 26L38 50Q29 62 17 52Z' + circle(50, 19, 7) + circle(17, 47, 4.5) + circle(83, 47, 4.5),
    detail: 'M26 74Q50 64 74 74',
  },
  cap: {
    d: 'M12 70C12 52 32 42 54 42C76 42 90 54 90 70Z M8 73H92V83H8Z M56 44C58 26 70 10 92 4C86 16 78 24 68 30C78 28 86 30 94 34C82 38 70 40 60 46Z',
    detail: 'M16 66C24 56 36 50 50 49M64 40C70 28 78 18 88 10',
  },
  sun: { d: sun() },
  star4: { d: 'M50 3C54 37 63 46 97 50C63 54 54 63 50 97C46 63 37 54 3 50C37 46 46 37 50 3Z' },
  star8: { d: star(8, 47, 22) + circle(50, 50, 9) },
  burst: { d: star(12, 48, 26) },
  snowflake: { d: snowflake(), stroke: true },
  moon: { d: 'M60 6A44 44 0 1 0 94 68A36 36 0 1 1 60 6Z' + circle(78, 22, 3) + circle(88, 40, 2) },
  bolt: { d: 'M60 3L17 57H45L36 97L83 39H55Z' },
  gem: {
    d: 'M27 14H73L94 38L50 94L6 38Z',
    detail: 'M6 38H94M27 14L38 38L50 94L62 38L73 14M38 38L50 14L62 38',
  },
  flower: { d: flower() + circle(50, 50, 9) },
  ankh: {
    d: 'M50 4C34 4 27 18 27 29C27 41 38 49 44 53H17V64H44V97H56V64H83V53H56C62 49 73 41 73 29C73 18 66 4 50 4ZM50 15C58 15 62 22 62 30C62 38 55 45 50 48C45 45 38 38 38 30C38 22 42 15 50 15Z',
    evenOdd: true,
  },
  flame: {
    d: 'M50 3C59 22 81 34 81 61C81 81 67 96 50 97C33 96 19 81 19 61C19 46 27 37 34 29C34 42 40 50 46 52C41 36 43 18 50 3Z',
    detail: 'M50 92C40 90 34 82 34 72C34 62 42 57 46 50C47 60 52 64 56 66C57 59 56 54 60 48C66 56 66 64 66 72C66 82 60 90 50 92Z',
  },
  tree: {
    d: 'M50 3L66 28H58L76 52H66L88 78H56V97H44V78H12L34 52H24L42 28H34Z',
    detail: 'M30 66Q50 58 70 62M38 42Q50 38 62 40',
  },
  tulip: {
    d: 'M50 60C34 60 24 46 24 26L36 36L50 14L64 36L76 26C76 46 66 60 50 60Z M47 60H53V96H47Z M50 88C40 74 26 70 16 72C24 84 38 90 50 92Z M50 84C58 72 72 66 84 68C76 80 62 86 50 88Z',
    detail: 'M50 22V52',
  },
} satisfies Record<string, Emblem>;

export type EmblemName = keyof typeof EMBLEMS;

/** Small scattered stars for the night skins: fixed positions, so every card looks the same. */
export const STARFIELD: [number, number, number][] = [
  [4, 6, 1.1], [17, 21, 0.7], [29, 9, 0.9], [41, 33, 1.3], [53, 14, 0.6], [8, 44, 0.8], [23, 51, 1.2],
  [36, 57, 0.6], [48, 47, 0.9], [57, 37, 0.7], [12, 31, 0.5], [32, 24, 0.5], [45, 3, 0.8], [55, 55, 0.5],
];
