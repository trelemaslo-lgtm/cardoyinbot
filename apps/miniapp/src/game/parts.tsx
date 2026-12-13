import { AnimatePresence, motion } from 'framer-motion';
import { Bot, Home, Layers, RotateCcw, User } from 'lucide-react';
import { PlayingCard } from '@card-arena/ui';
import type { Card } from '@card-arena/game-engines';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { Button, cx, Glass } from '../components/ui';
import { key, SUIT_NAME, uiRank } from './cards';
import { tr } from '../i18n';

export function TableHeader({ title, exitTo, right }: { title: string; exitTo: string; right?: ReactNode }) {
  const navigate = useNavigate();
  return (
    <div className="safe-top flex items-center justify-between gap-2 pt-2 text-xs font-bold text-muted">
      <span className="truncate">{title}</span>
      <div className="flex items-center gap-2">
        {right}
        <button type="button" onClick={() => navigate(exitTo)} className="rounded-full px-3 py-1 text-accent">
          {tr('Выйти')}
        </button>
      </div>
    </div>
  );
}

/** Online tables: which display names belong to people (they get a person icon instead of the bot icon). */
export const HumanNames = createContext<ReadonlySet<string> | null>(null);

export function SeatIcon({ name, me, className }: { name: string; me?: boolean; className?: string }) {
  const humans = useContext(HumanNames);
  return me || humans?.has(name) ? <User className={className} /> : <Bot className={className} />;
}

export function SeatBadge({
  name, cards, active, tag, tagTone = 'accent', sub, me, highlight, bubble,
}: {
  name: string;
  cards?: number;
  active?: boolean;
  tag?: string | null;
  tagTone?: 'accent' | 'danger' | 'muted';
  sub?: ReactNode;
  me?: boolean;
  highlight?: 'partner' | null;
  bubble?: string | null;
}) {
  return (
    <div className="relative flex w-[76px] flex-col items-center">
      <AnimatePresence>
        {bubble && (
          <motion.span
            key={bubble}
            initial={{ opacity: 0, y: 6, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            className="absolute -top-3 z-20 rounded-full bg-surface-strong px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap shadow ring-1 ring-line"
          >
            {bubble}
          </motion.span>
        )}
      </AnimatePresence>
      <div
        className={cx(
          'grid size-10 place-items-center rounded-full bg-surface-strong ring-2 transition-all',
          active ? 'ring-accent shadow-[0_0_18px_var(--ca-glow)]' : highlight === 'partner' ? 'ring-accent/40' : 'ring-line',
        )}
      >
        <SeatIcon name={name} me={me} className="size-5 text-accent" />
      </div>
      <span className="mt-1 max-w-full truncate text-xs font-bold">{name}</span>
      {cards !== undefined && (
        <span className="flex items-center gap-1 text-[11px] font-semibold text-muted tabular-nums">
          <Layers className="size-3" /> {cards}
        </span>
      )}
      {sub && <div className="text-[11px] font-bold tabular-nums">{sub}</div>}
      {tag && (
        <span
          className={cx(
            'mt-0.5 rounded-full px-1.5 text-[9px] font-bold tracking-wide whitespace-nowrap uppercase',
            tagTone === 'danger' ? 'bg-danger/15 text-danger' : tagTone === 'muted' ? 'bg-surface text-muted' : 'bg-accent/15 text-accent',
          )}
        >
          {tag}
        </span>
      )}
    </div>
  );
}

const HAND_W = 64;

/** Fanned hand that always fits the screen. */
export function Hand({
  cards, playable, selected, onTap, fourColor, dim,
}: {
  cards: Card[];
  playable: (c: Card) => boolean;
  selected?: (c: Card) => boolean;
  onTap: (c: Card) => void;
  fourColor: boolean;
  /** Darken unplayable cards (when it is our move). */
  dim: boolean;
}) {
  const maxWidth = Math.min(typeof window !== 'undefined' ? window.innerWidth : 390, 512) - 24;
  const step = cards.length > 1 ? Math.min(HAND_W + 4, (maxWidth - HAND_W) / (cards.length - 1)) : 0;
  const mid = (cards.length - 1) / 2;
  return (
    <div className="safe-bottom relative mt-1 flex h-[132px] shrink-0 justify-center pb-2" aria-label={tr('Ваши карты')}>
      <div className="relative h-full" style={{ width: cards.length ? HAND_W + step * (cards.length - 1) : 0 }}>
        <AnimatePresence>
          {cards.map((c, i) => {
            const ok = playable(c);
            const sel = selected?.(c) ?? false;
            return (
              <motion.button
                key={key(c)}
                layoutId={key(c)}
                type="button"
                onClick={() => onTap(c)}
                data-playable={ok || undefined}
                initial={{ opacity: 0, y: 80 }}
                animate={{ opacity: 1, y: sel ? -26 : ok && dim ? -8 : 6, rotate: (i - mid) * Math.min(3, 18 / Math.max(cards.length, 1)) }}
                exit={{ opacity: 0 }}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className={cx('absolute top-4 rounded-[7px]', dim && !ok && 'brightness-75')}
                style={{ left: i * step, zIndex: i, transformOrigin: '50% 120%' }}
                aria-label={`${uiRank(c)} ${SUIT_NAME[c.suit]}${ok ? tr(', можно сыграть') : ''}`}
              >
                <PlayingCard suit={c.suit} rank={uiRank(c)} width={HAND_W} fourColor={fourColor} className={cx(sel && 'outline-3 outline-solid outline-accent')} />
              </motion.button>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}

export type SeatPos = 'bottom' | 'left' | 'top' | 'right' | 'top-left' | 'top-right';

/** Where each seat sits around the table, seen from seat 0 (clockwise = to the left). */
/** Table layout around the viewer: `me` sits at the bottom, the others follow clockwise (left, top, right). */
export function seatPositions(seats: number[], me = 0): Record<number, SeatPos> {
  const n = Math.max(...seats) + 1;
  const others = seats.filter((s) => s !== me).sort((a, b) => ((a - me + n) % n) - ((b - me + n) % n));
  const layout: SeatPos[] =
    others.length === 1 ? ['top'] : others.length === 2 ? ['top-left', 'top-right'] : ['left', 'top', 'right'];
  const out: Record<number, SeatPos> = { [me]: 'bottom' };
  others.forEach((s, i) => (out[s] = layout[i]!));
  return out;
}

const OFFSET: Record<SeatPos, { x: number; y: number; r: number }> = {
  bottom: { x: 0, y: 38, r: 0 },
  top: { x: 0, y: -38, r: 180 },
  left: { x: -58, y: 0, r: 90 },
  right: { x: 58, y: 0, r: -90 },
  'top-left': { x: -42, y: -26, r: 150 },
  'top-right': { x: 42, y: -26, r: -150 },
};

/** Cards of the current trick, each pushed toward the seat that played it. */
export function TrickArea({ trick, pos, fourColor, winner }: { trick: { seat: number; card: Card }[]; pos: Record<number, SeatPos>; fourColor: boolean; winner?: number | null }) {
  return (
    <div className="relative mx-auto h-[190px] w-[230px]">
      <AnimatePresence>
        {trick.map((t, i) => {
          const o = OFFSET[pos[t.seat] ?? 'bottom'];
          const win = winner !== undefined && winner !== null;
          const w = OFFSET[pos[winner ?? 0] ?? 'bottom'];
          return (
            <motion.div
              key={key(t.card)}
              layoutId={key(t.card)}
              className="absolute top-1/2 left-1/2"
              style={{ zIndex: i, marginLeft: -27, marginTop: -38 }}
              initial={{ opacity: 0, x: o.x * 2.4, y: o.y * 2.4 }}
              animate={{ opacity: 1, x: o.x, y: o.y, rotate: (i - 1.5) * 4 }}
              exit={{ opacity: 0, x: win ? w.x * 3 : 0, y: win ? w.y * 3 : 0, scale: 0.6, transition: { duration: 0.35 } }}
            >
              <PlayingCard suit={t.card.suit} rank={uiRank(t.card)} width={54} fourColor={fourColor} />
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

export function ResultModal({
  open, title, subtitle, icon, children, primary, secondary,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  icon: ReactNode;
  children?: ReactNode;
  primary: { label: string; onClick: () => void; icon?: ReactNode };
  secondary?: { label: string; onClick: () => void; icon?: ReactNode };
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/55 px-6 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <Glass strong className="max-h-[90dvh] w-full max-w-sm overflow-y-auto p-6 text-center" initial={{ scale: 0.85, y: 20 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 22 }}>
            <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-accent/15 text-accent">{icon}</div>
            <h2 className="mt-3 text-xl font-extrabold">{title}</h2>
            {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
            {children}
            <div className={cx('mt-5 grid gap-2', secondary ? 'grid-cols-2' : 'grid-cols-1')}>
              {secondary && (
                <Button variant="secondary" icon={secondary.icon ?? <Home className="size-4" />} onClick={secondary.onClick}>
                  {secondary.label}
                </Button>
              )}
              <Button icon={primary.icon ?? <RotateCcw className="size-4" />} onClick={primary.onClick}>
                {primary.label}
              </Button>
            </div>
          </Glass>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function StatusLine({ error, text }: { error: string | null; text: string }) {
  return (
    <AnimatePresence mode="wait">
      <motion.p
        key={error ?? text}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        role={error ? 'alert' : 'status'}
        className={cx('min-h-5 px-2 text-center text-sm font-semibold', error ? 'text-danger' : 'text-ink')}
      >
        {error ?? text}
      </motion.p>
    </AnimatePresence>
  );
}

/** Online: countdown to the automatic next deal and who is already ready. */
export function NextHint({ online }: { online: { nextVotes: number[]; nextAt: number | null } }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const left = online.nextAt ? Math.max(0, Math.ceil((online.nextAt - now) / 1000)) : null;
  return (
    <p className="mt-3 text-xs text-muted tabular-nums">
      {left !== null ? tr('Следующая раздача через {0} с', { 0: left }) : tr('Ждём игроков')}
      {online.nextVotes.length ? tr(' · готовы: {0}', { 0: online.nextVotes.length }) : ''}
    </p>
  );
}
