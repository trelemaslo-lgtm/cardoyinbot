import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import type { ReactNode } from 'react';

/**
 * Showcase wrapper: the child tilts in 3D toward the finger / pointer and catches a moving glare,
 * like holding a real foil card. Springs back when released.
 */
export function TiltCard({ children, max = 16, radius = 8, className }: { children: ReactNode; max?: number; radius?: number; className?: string }) {
  const reduce = useReducedMotion();
  const px = useMotionValue(0.5);
  const py = useMotionValue(0.5);
  const sx = useSpring(px, { stiffness: 220, damping: 18 });
  const sy = useSpring(py, { stiffness: 220, damping: 18 });
  const rotateY = useTransform(sx, [0, 1], [-max, max]);
  const rotateX = useTransform(sy, [0, 1], [max, -max]);
  const gx = useTransform(sx, (v) => `${v * 100}%`);
  const gy = useTransform(sy, (v) => `${v * 100}%`);
  const go = useMotionValue(0);

  if (reduce) return <div className={className}>{children}</div>;

  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    px.set(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
    py.set(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)));
    go.set(1);
  };
  const leave = () => {
    px.set(0.5);
    py.set(0.5);
    go.set(0);
  };

  return (
    <div className={className} style={{ perspective: 600 }} onPointerMove={move} onPointerDown={move} onPointerLeave={leave} onPointerUp={leave} onPointerCancel={leave}>
      <motion.div style={{ rotateX, rotateY, transformStyle: 'preserve-3d', position: 'relative', borderRadius: radius }} whileTap={{ scale: 1.06 }}>
        {children}
        <motion.span className="ca-glare" style={{ ['--gx' as string]: gx, ['--gy' as string]: gy, ['--go' as string]: go, borderRadius: radius }} />
      </motion.div>
    </div>
  );
}
