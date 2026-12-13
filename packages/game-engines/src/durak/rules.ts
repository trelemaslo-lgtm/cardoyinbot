/**
 * Rule options for Дурак. Each option is an explicit, named choice; defaults follow the most common
 * Russian rules for подкидной / переводной with a 36-card deck.
 */
export type DurakVariant = 'podkidnoy' | 'perevodnoy';

export interface DurakRules {
  variant: DurakVariant;
  /** Cards dealt to each player and refilled to after each bout. */
  handSize: number;
  /** Hard cap on attack cards in one bout. */
  maxBoutCards: number;
  /** Many tables allow only 5 attack cards in the very first bout of the game ("первый отбой — 5 карт"). */
  firstBoutLimit: number;
  /**
   * Who may throw in (подкидывать):
   *  - 'all': every player except the defender (common for 3+ players);
   *  - 'neighbors': only the main attacker and the player on the defender's other side.
   */
  throwIn: 'all' | 'neighbors';
}

export const DEFAULT_DURAK_RULES: DurakRules = {
  variant: 'podkidnoy',
  handSize: 6,
  maxBoutCards: 6,
  firstBoutLimit: 5,
  throwIn: 'all',
};

export function normalizeRules(partial: Partial<DurakRules> = {}): DurakRules {
  const r = { ...DEFAULT_DURAK_RULES, ...partial };
  if (r.variant !== 'podkidnoy' && r.variant !== 'perevodnoy') throw new Error('invalid variant');
  if (r.throwIn !== 'all' && r.throwIn !== 'neighbors') throw new Error('invalid throwIn');
  if (![5, 6].includes(r.firstBoutLimit)) throw new Error('firstBoutLimit must be 5 or 6');
  if (r.handSize !== 6 || r.maxBoutCards !== 6) throw new Error('only 6-card hands are supported');
  return r;
}
