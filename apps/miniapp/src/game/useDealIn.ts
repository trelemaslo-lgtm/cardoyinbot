import { useEffect, useRef } from 'react';

/**
 * Deal animation: cards that just appeared in a hand get a staggered delay (in seconds), so a fresh deal
 * flies in one card after another while later re-renders (selection, reordering) stay instant.
 */
export function useDealIn(keys: string[], step = 0.06): (key: string) => number {
  const seen = useRef<Set<string> | null>(null);
  const fresh = seen.current ? keys.filter((k) => !seen.current!.has(k)) : keys;
  useEffect(() => {
    seen.current = new Set(keys);
  });
  return (k) => {
    const i = fresh.indexOf(k);
    return i < 0 ? 0 : i * step;
  };
}
