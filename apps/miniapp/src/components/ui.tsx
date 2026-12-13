import { motion, type HTMLMotionProps } from 'framer-motion';
import { Loader2, Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { haptic } from '../lib/telegram';
import { sfx } from '../lib/sound';
import { tr } from '../i18n';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

export function Glass({ className, strong, ...rest }: HTMLMotionProps<'div'> & { strong?: boolean }) {
  return <motion.div className={cx(strong ? 'glass-strong' : 'glass', 'rounded-3xl', className)} {...rest} />;
}

type Variant = 'primary' | 'secondary' | 'ghost';
interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: Variant;
  icon?: ReactNode;
  loading?: boolean;
  locked?: boolean;
  block?: boolean;
  children?: ReactNode;
}

export function Button({ variant = 'primary', icon, loading, locked, block, className, children, onClick, disabled, ...rest }: ButtonProps) {
  const isDisabled = disabled || loading || locked;
  return (
    <motion.button
      type="button"
      whileTap={isDisabled ? undefined : { scale: 0.96 }}
      disabled={isDisabled}
      onClick={(e) => {
        haptic.impact('light');
        sfx.tap();
        onClick?.(e);
      }}
      className={cx(
        'inline-flex h-12 items-center justify-center gap-2 rounded-2xl px-5 text-[15px] font-semibold tracking-wide transition-[opacity,background] select-none',
        variant === 'primary' && 'bg-accent-gradient text-on-accent shadow-[0_10px_30px_-10px_var(--ca-glow)]',
        variant === 'primary' && !isDisabled && 'shine',
        variant === 'secondary' && 'glass text-ink',
        variant === 'ghost' && 'text-accent hover:bg-surface',
        isDisabled && 'opacity-50',
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-5 animate-spin" /> : locked ? <Lock className="size-4" /> : icon}
      {children}
    </motion.button>
  );
}

export function PageHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-3">
      <div>
        <h1 className="text-[28px] leading-tight font-extrabold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mt-7 mb-3 flex items-center justify-between">
      <h2 className="text-xs font-bold tracking-[0.18em] text-muted uppercase">{children}</h2>
      {right}
    </div>
  );
}

export function Badge({ children, tone = 'accent' }: { children: ReactNode; tone?: 'accent' | 'muted' }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wide uppercase',
        tone === 'accent' ? 'bg-accent/15 text-accent ring-1 ring-accent/30' : 'bg-surface-strong text-muted ring-1 ring-line',
      )}
    >
      {children}
    </span>
  );
}

export function Segmented<T extends string>({ value, options, onChange, size = 'md' }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; size?: 'sm' | 'md' }) {
  return (
    <div className="glass relative flex rounded-2xl p-1">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => {
              if (!active) {
                haptic.tap();
                onChange(o.value);
              }
            }}
            className={cx('relative flex-1 rounded-xl font-semibold transition-colors', size === 'sm' ? 'h-8 text-xs' : 'h-10 text-sm', active ? 'text-on-accent' : 'text-muted')}
            aria-pressed={active}
          >
            {active && <motion.span layoutId={`seg-${options.map((x) => x.value).join()}`} className="bg-accent-gradient absolute inset-0 rounded-xl" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
            <span className="relative z-10 inline-flex items-center justify-center gap-1.5">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Toggle({ checked, onChange, label, description, icon }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; icon?: ReactNode }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => {
        haptic.tap();
        onChange(!checked);
      }}
      className="flex w-full items-center gap-3 px-4 py-3.5 text-left"
    >
      {icon && <span className="grid size-9 place-items-center rounded-xl bg-accent/12 text-accent">{icon}</span>}
      <span className="flex-1">
        <span className="block text-[15px] font-semibold">{label}</span>
        {description && <span className="block text-xs text-muted">{description}</span>}
      </span>
      <span className={cx('relative h-7 w-12 rounded-full transition-colors', checked ? 'bg-accent' : 'bg-surface-strong ring-1 ring-line')}>
        <motion.span layout transition={{ type: 'spring', stiffness: 600, damping: 35 }} className={cx('absolute top-1 size-5 rounded-full bg-white shadow', checked ? 'right-1' : 'left-1')} />
      </span>
    </button>
  );
}

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <Glass className="flex flex-col items-center px-6 py-9 text-center" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <div className="mb-4 grid size-16 place-items-center rounded-2xl bg-accent/12 text-accent ring-1 ring-accent/25">{icon}</div>
      <h3 className="text-lg font-bold">{title}</h3>
      <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-muted">{text}</p>
      {action && <div className="mt-5 w-full">{action}</div>}
    </Glass>
  );
}

/** Honest marker for features whose backend ships in a later development phase. */
export function PhaseNotice({ phase, children }: { phase: number; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-dashed border-line-strong bg-accent/5 px-4 py-3 text-sm text-muted">
      <Badge>{tr('Фаза')} {phase}</Badge>
      <p className="leading-snug">{children}</p>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('animate-pulse rounded-2xl bg-surface-strong', className)} />;
}
