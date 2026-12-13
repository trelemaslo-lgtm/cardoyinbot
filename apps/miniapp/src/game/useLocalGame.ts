import { useCallback, useEffect, useRef, useState } from 'react';
import { haptic } from '../lib/telegram';
import { sfx } from '../lib/sound';
import { tr } from '../i18n';

export const ME = 0;

/** Omit that keeps each member of a union separate. */
export type WithoutPlayer<A> = A extends unknown ? Omit<A, 'player'> : never;
export const BOT_NAMES = [tr('Миша'), tr('Оля'), tr('Дима'), tr('Катя'), tr('Саша')];

export function randomSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]!;
}

/**
 * Everything a turn-based engine needs to be played locally against bots.
 * Exactly one seat acts at a time (`actor`), which holds for Козёл, 108 and Тысяча.
 */
export interface LocalGameSpec<S, A extends { player: number }, V> {
  create: (seed: number) => S;
  apply: (s: S, a: A) => S;
  /** Seat whose move is awaited, or null between deals and at the end. */
  actor: (s: S) => number | null;
  bot: (s: S, seat: number, rng: () => number) => A | null;
  view: (s: S, seat: number) => V;
  /** How long the bot "thinks" before this action. */
  botDelay?: (s: S, a: A) => number;
  /** Pause after a move (e.g. let a finished trick stay on the table). */
  pauseAfter?: (prev: S, next: S) => number;
  /** Action that starts the next deal/round, if any. */
  next?: (s: S) => A | null;
  errorText: (e: unknown) => string;
}

export function useLocalGame<S, A extends { player: number }, V>(spec: LocalGameSpec<S, A, V>) {
  const [state, setState] = useState<S>(() => spec.create(randomSeed()));
  const stateRef = useRef(state);
  const [thinking, setThinking] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [holdUntil, setHoldUntil] = useState(0);
  const [hold, setHold] = useState(false);
  const rngRef = useRef(Math.random);
  const specRef = useRef(spec);
  specRef.current = spec;

  const apply = useCallback((a: A) => {
    const prev = stateRef.current;
    const next = specRef.current.apply(prev, a);
    stateRef.current = next;
    setState(next);
    const pause = specRef.current.pauseAfter?.(prev, next) ?? 0;
    if (pause > 0) {
      setHold(true);
      setHoldUntil(Date.now() + pause);
    } else setHold(false);
    sfx.card();
  }, []);

  useEffect(() => {
    if (!hold) return;
    const t = setTimeout(() => setHold(false), Math.max(0, holdUntil - Date.now()));
    return () => clearTimeout(t);
  }, [hold, holdUntil]);

  // Bot loop.
  useEffect(() => {
    const seat = spec.actor(state);
    if (seat === null || seat === ME || hold) {
      setThinking(null);
      return;
    }
    const action = spec.bot(state, seat, rngRef.current);
    if (!action) return;
    setThinking(seat);
    const delay = (spec.botDelay?.(state, action) ?? 800) + Math.random() * 300;
    const t = setTimeout(() => {
      setThinking(null);
      try {
        apply(action);
      } catch (e) {
        console.error('bot proposed an illegal move', e);
      }
    }, delay);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, hold, apply]);

  const act = useCallback(
    (a: WithoutPlayer<A>) => {
      setError(null);
      try {
        apply({ ...a, player: ME } as unknown as A);
        setHold(false);
        haptic.impact('light');
        return true;
      } catch (e) {
        haptic.notify('error');
        setError(specRef.current.errorText(e));
        return false;
      }
    },
    [apply],
  );

  const nextDeal = useCallback(() => {
    const a = specRef.current.next?.(stateRef.current);
    if (!a) return;
    const n = specRef.current.apply(stateRef.current, a);
    stateRef.current = n;
    setState(n);
    setHold(false);
    setError(null);
  }, []);

  const restart = useCallback(() => {
    const fresh = specRef.current.create(randomSeed());
    stateRef.current = fresh;
    setState(fresh);
    setHold(false);
    setError(null);
  }, []);

  return { state, view: spec.view(state, ME), thinking, error, hold, act, nextDeal, restart, clearError: () => setError(null) };
}

/** What a game table needs from whoever runs the game: the local bot loop or the online room. */
export interface TableGame<V, A> {
  view: V;
  /** Seat that is "thinking" (bots locally; whoever is on the clock online). */
  thinking: number | null;
  error: string | null;
  /** Hold a finished trick on the table for a moment; no moves meanwhile. */
  hold: boolean;
  act: (a: WithoutPlayer<A>) => unknown;
  nextDeal: () => void;
  restart: () => void;
}

export interface OnlineTableInfo {
  /** Seats that already pressed "next" between deals. */
  nextVotes: number[];
  nextAt: number | null;
}

export interface TableProps<V, A> {
  game: TableGame<V, A>;
  /** The viewer's seat. */
  me: number;
  names: string[];
  exitTo: string;
  /** Set when playing online: the final result is shown by the room, not the table. */
  online?: OnlineTableInfo;
}
