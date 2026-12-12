import { useState } from 'react';
import { cx } from './ui';

export function Avatar({ name, src, size = 44, ring }: { name: string; src?: string | null; size?: number; ring?: boolean }) {
  const [failed, setFailed] = useState(false);
  const initials = name.trim().slice(0, 1).toUpperCase() || '?';
  return (
    <div
      className={cx('relative grid flex-none place-items-center overflow-hidden rounded-full font-bold text-on-accent bg-accent-gradient', ring && 'outline-2 outline-solid outline-accent outline-offset-2')}
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      {src && !failed ? (
        <img src={src} alt="" className="size-full object-cover" referrerPolicy="no-referrer" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        initials
      )}
    </div>
  );
}
