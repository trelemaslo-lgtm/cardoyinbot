import type { Card, Suit } from '../cards';
import { attackerSeats, beats, legalMoves, type DurakAction, type DurakState } from './engine';

export type BotLevel = 'easy' | 'normal';

/** Card "cost" for the bot: trumps are worth much more than plain cards. */
function value(c: Card, trump: Suit): number {
  return c.rank + (c.suit === trump ? 20 : 0);
}

function cheapest(cards: Card[], trump: Suit): Card | undefined {
  return cards.slice().sort((a, b) => value(a, trump) - value(b, trump))[0];
}

/**
 * Greedy cover plan for all uncovered attacks: handle the strongest attack first,
 * each with the cheapest card that beats it. Returns null if some card cannot be covered.
 */
function coverPlan(s: DurakState, player: number): { attackIndex: number; card: Card }[] | null {
  const hand = s.players[player]!.hand.slice();
  const open = s.table
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => !t.defense)
    .sort((a, b) => value(b.t.attack, s.trump) - value(a.t.attack, s.trump));
  const plan: { attackIndex: number; card: Card }[] = [];
  for (const { t, i } of open) {
    const card = cheapest(hand.filter((c) => beats(t.attack, c, s.trump)), s.trump);
    if (!card) return null;
    hand.splice(hand.indexOf(card), 1);
    plan.push({ attackIndex: i, card });
  }
  return plan;
}

/**
 * Picks one action for `player`, or null if that player should wait.
 * `rng` is injected so bot games are reproducible in tests.
 */
export function chooseBotAction(s: DurakState, player: number, level: BotLevel, rng: () => number = Math.random): DurakAction | null {
  if (s.phase !== 'playing') return null;
  const moves = legalMoves(s, player);
  const trump = s.trump;
  const endgame = s.deck.length === 0;

  // ---------------- defending
  if (player === s.defender && !s.taking && moves.canTake) {
    if (level === 'easy') {
      if (moves.transfer.length && rng() < 0.5) return { type: 'transfer', player, card: moves.transfer[0]! };
      const d = moves.defend[0];
      if (d && rng() < 0.85) return { type: 'defend', player, attackIndex: d.attackIndex, card: d.cards[Math.floor(rng() * d.cards.length)]! };
      return { type: 'take', player };
    }

    // Transfer with a plain (non-trump) card when available: it costs nothing.
    const plainTransfer = moves.transfer.find((c) => c.suit !== trump);
    if (plainTransfer) return { type: 'transfer', player, card: plainTransfer };

    const plan = coverPlan(s, player);
    if (!plan) {
      if (moves.transfer.length) return { type: 'transfer', player, card: cheapest(moves.transfer, trump)! };
      return { type: 'take', player };
    }
    // Early in the game, don't burn high trumps to cover a single cheap card.
    const expensive = plan.filter((p) => p.card.suit === trump && p.card.rank >= 12).length;
    if (!endgame && s.deck.length > 8 && expensive > 0 && s.table.length <= 2) return { type: 'take', player };
    const first = plan[0]!;
    return { type: 'defend', player, attackIndex: first.attackIndex, card: first.card };
  }

  // ---------------- attacking / throwing in
  if (!attackerSeats(s).includes(player)) return null;
  if (s.table.length > 0 && s.passed.includes(player)) return null;

  if (s.table.length === 0) {
    if (player !== s.attacker || moves.attack.length === 0) return null;
    if (level === 'easy') return { type: 'attack', player, card: moves.attack[Math.floor(rng() * moves.attack.length)]! };
    // Lead the lowest plain card, preferring a rank we hold several of (more throw-in options).
    const hand = s.players[player]!.hand;
    const counts = new Map<number, number>();
    for (const c of hand) counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
    const sorted = moves.attack.slice().sort((a, b) => value(a, trump) - (counts.get(a.rank)! - 1) * 2 - (value(b, trump) - (counts.get(b.rank)! - 1) * 2));
    return { type: 'attack', player, card: sorted[0]! };
  }

  if (moves.attack.length > 0) {
    if (level === 'easy') {
      if (rng() < 0.5) return { type: 'attack', player, card: moves.attack[0]! };
    } else {
      // Throw in cheap plain cards; in the endgame or when the defender is taking, unload more.
      const limitRank = endgame ? 15 : s.taking ? 12 : 10;
      const candidates = moves.attack.filter((c) => (c.suit !== trump || endgame) && c.rank <= limitRank);
      const pick = cheapest(candidates, trump);
      if (pick) return { type: 'attack', player, card: pick };
    }
  }
  return moves.canPass ? { type: 'pass', player } : null;
}
