import { useState } from 'react';
import { cx } from './ui';

/**
 * Round avatar. `frame` draws a cosmetic ring (CSS `.ca-frame`), `premium` adds the golden aura and,
 * with the crown frame, a crown on top.
 */
export function Avatar({ name, src, size = 44, ring, frame, premium }: { name: string; src?: string | null; size?: number; ring?: boolean; frame?: string | null; premium?: boolean }) {
  const [failed, setFailed] = useState(false);
  const initials = name.trim().slice(0, 1).toUpperCase() || '?';
  const hasFrame = !!frame && frame !== 'none';
  return (
    <div className="relative flex-none" style={{ width: size, height: size }}>
      <div
        className={cx(
          'grid size-full place-items-center overflow-hidden rounded-full font-bold text-on-accent bg-accent-gradient',
          ring && !hasFrame && 'outline-2 outline-solid outline-accent outline-offset-2',
          premium && !hasFrame && 'ca-premium-aura',
        )}
        style={{ fontSize: size * 0.42 }}
      >
        {src && !failed ? (
          <img src={src} alt="" className="size-full object-cover" referrerPolicy="no-referrer" loading="lazy" onError={() => setFailed(true)} />
        ) : (
          initials
        )}
      </div>
      {hasFrame && <span className="ca-frame" data-frame={frame} style={{ inset: -Math.max(3, size * 0.08), padding: Math.max(2, size * 0.06) }} />}
      {(frame === 'frame-royal' || (premium && !hasFrame && size >= 56)) && (
        <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 drop-shadow" style={{ top: -size * 0.36, fontSize: size * 0.36 }} aria-hidden>
          👑
        </span>
      )}
    </div>
  );
}
