/** Game identifiers. Stored in Postgres as the `game_type` enum — keep in sync with migrations. */
export const GAME_TYPES = ['durak', 'kozel', 'game108', 'thousand'] as const;
export type GameType = (typeof GAME_TYPES)[number];

export const DURAK_VARIANTS = ['podkidnoy', 'perevodnoy'] as const;
export type DurakVariant = (typeof DURAK_VARIANTS)[number];

export interface GameInfo {
  id: GameType;
  title: string;
  subtitle: string;
  minPlayers: number;
  maxPlayers: number;
  /** Deck used by the standard ruleset. */
  deck: '36' | '24';
  teams: boolean;
  variants: { id: string; title: string }[];
  /** Development phase the engine ships in. */
  phase: 2 | 3;
  summary: string;
}

/**
 * Catalogue shown in the client. Rule *engines* live in packages/game-engines;
 * this is display metadata only and has no authority over gameplay.
 */
export const GAMES: readonly GameInfo[] = [
  {
    id: 'durak',
    title: 'Дурак',
    subtitle: 'Подкидной · Переводной',
    minPlayers: 2,
    maxPlayers: 6,
    deck: '36',
    teams: false,
    variants: [
      { id: 'podkidnoy', title: 'Подкидной' },
      { id: 'perevodnoy', title: 'Переводной' },
    ],
    phase: 2,
    summary:
      'Колода 36 карт, козырь — масть открытой карты под колодой. Отбивайтесь старшей картой той же масти или козырем. Кто последним остался с картами — дурак.',
  },
  {
    id: 'kozel',
    title: 'Козёл',
    subtitle: '4 игрока · 2 на 2',
    minPlayers: 4,
    maxPlayers: 4,
    deck: '36',
    teams: true,
    variants: [{ id: 'classic', title: 'Классический' }],
    phase: 3,
    summary:
      'Командная взяточная игра 2 на 2. Дамы и валеты — постоянные старшие козыри. Взятки приносят очки по достоинству карт; первая команда, набравшая 12 очков партии, побеждает.',
  },
  {
    id: 'game108',
    title: '108',
    subtitle: '2–6 игроков · штрафные очки',
    minPlayers: 2,
    maxPlayers: 6,
    deck: '36',
    teams: false,
    variants: [{ id: 'classic', title: 'Классический' }],
    phase: 3,
    summary:
      'Сбрасывайте карты в масть или по достоинству. Особые карты заставляют соперников брать карты, пропускать ход или меняют масть. Оставшиеся на руках карты — штрафные очки; цель — не превысить 108.',
  },
  {
    id: 'thousand',
    title: 'Тысяча',
    subtitle: '2–4 игрока · торговля',
    minPlayers: 2,
    maxPlayers: 4,
    deck: '24',
    teams: false,
    variants: [{ id: 'classic', title: 'Классическая' }],
    phase: 3,
    summary:
      'Колода 24 карты. Торговля за прикуп, марьяжи объявляют козырь. Цель — первым набрать 1000 очков.',
  },
] as const;
