import { durak, type Card } from '@card-arena/game-engines';
import { useCallback, useEffect, useRef, useState } from 'react';
import { haptic } from '../lib/telegram';
import { sfx } from '../lib/sound';
import { tr } from '../i18n';

export interface BotGameConfig {
  variant: durak.DurakVariant;
  opponents: number; // 1..5
  level: durak.BotLevel;
  firstBoutLimit: 5 | 6;
  throwIn: 'all' | 'neighbors';
}

export const HUMAN = 0;
const BOT_NAMES = [tr('Миша'), tr('Оля'), tr('Дима'), tr('Катя'), tr('Саша')];

export type Bubble = { text: string; tone: 'neutral' | 'warn' | 'good' };

function randomSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]!;
}

export function bubbleFor(a: durak.DurakAction): Bubble | null {
  switch (a.type) {
    case 'pass': return { text: tr('Пас'), tone: 'neutral' };
    case 'take': return { text: tr('Беру'), tone: 'warn' };
    case 'transfer': return { text: tr('Перевод!'), tone: 'good' };
    default: return null;
  }
}

/**
 * Local game against bots. The rules engine is the same one the online server will use;
 * here it simply runs in the browser because nothing is at stake (no rating, no XP).
 */
export function useBotGame(config: BotGameConfig) {
  const names = [tr('Вы'), ...BOT_NAMES.slice(0, config.opponents)];
  const create = useCallback(
    () =>
      durak.newGame({
        playerIds: names,
        seed: randomSeed(),
        rules: { variant: config.variant, firstBoutLimit: config.firstBoutLimit, throwIn: config.throwIn },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [config.variant, config.opponents, config.firstBoutLimit, config.throwIn],
  );

  const [state, setState] = useState<durak.DurakState>(create);
  const stateRef = useRef(state);
  const [bubbles, setBubbles] = useState<Record<number, Bubble>>({});
  const [thinking, setThinking] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rngRef = useRef(Math.random);

  /** Applies an action synchronously (so illegal moves throw to the caller), then publishes the new state. */
  const apply = useCallback((a: durak.DurakAction) => {
    const prev = stateRef.current;
    const next = durak.applyAction(prev, a);
    stateRef.current = next;
    setState(next);
    const b = bubbleFor(a);
    if (next.boutNo !== prev.boutNo || next.phase !== prev.phase) {
      setBubbles({});
      if (next.lastBout?.result === 'discarded') sfx.success();
    } else if (b) {
      setBubbles((m) => ({ ...m, [a.player]: b }));
    }
    if (a.type === 'attack' || a.type === 'defend' || a.type === 'transfer') sfx.card();
  }, []);

  // Bot loop: one bot action per tick, with a human-readable delay.
  useEffect(() => {
    if (state.phase !== 'playing') {
      setThinking(null);
      return;
    }
    const humanOut = state.players[HUMAN]!.out;
    const order = [state.defender, ...state.players.map((_, i) => i).filter((i) => i !== state.defender)];
    for (const seat of order) {
      if (seat === HUMAN) continue;
      const action = durak.chooseBotAction(state, seat, config.level, rngRef.current);
      if (!action) continue;
      setThinking(seat);
      const base = action.type === 'pass' ? 450 : action.type === 'defend' ? 750 : 900;
      const delay = humanOut ? 220 : base + Math.random() * 350;
      const t = setTimeout(() => {
        setThinking(null);
        try {
          apply(action);
        } catch (e) {
          console.error('bot proposed an illegal move', e); // engine tests make this unreachable
        }
      }, delay);
      return () => clearTimeout(t);
    }
    setThinking(null);
  }, [state, config.level, apply]);

  const act = useCallback(
    (a: HumanAction) => {
      setError(null);
      try {
        apply({ ...a, player: HUMAN } as durak.DurakAction);
        haptic.impact('light');
      } catch (e) {
        haptic.notify('error');
        setError(e instanceof durak.DurakError ? errorText(e.code) : tr('Так нельзя'));
      }
    },
    [apply],
  );

  const restart = useCallback(() => {
    const fresh = create();
    stateRef.current = fresh;
    setState(fresh);
    setBubbles({});
    setError(null);
  }, [create]);

  const view = durak.viewFor(state, HUMAN);
  return {
    view,
    names,
    bubbles,
    thinking,
    error,
    restart,
    attack: (card: Card) => act({ type: 'attack', card } as HumanAction),
    defend: (attackIndex: number, card: Card) => act({ type: 'defend', attackIndex, card } as HumanAction),
    transfer: (card: Card) => act({ type: 'transfer', card } as HumanAction),
    take: () => act({ type: 'take' }),
    pass: () => act({ type: 'pass' }),
  };
}

type HumanAction = durak.DurakAction extends infer A ? (A extends { player: number } ? Omit<A, 'player'> : never) : never;

export function errorText(code: durak.DurakErrorCode): string {
  switch (code) {
    case 'rank_not_on_table': return tr('Подкидывать можно только карты того же достоинства, что на столе');
    case 'bout_limit': return tr('Больше карт в этом отбое подкинуть нельзя');
    case 'defender_cannot_cover': return tr('У защищающегося не хватит карт, чтобы отбиться');
    case 'does_not_beat': return tr('Эта карта не бьёт');
    case 'transfer_not_allowed': return tr('Перевести нельзя');
    case 'not_your_turn': return tr('Сейчас не ваш ход');
    default: return tr('Так нельзя');
  }
}
