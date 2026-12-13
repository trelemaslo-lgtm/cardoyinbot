import { AnimatePresence, motion } from 'framer-motion';
import { Gamepad2, House, Swords, Trophy, User } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { bindBackButton, haptic } from '../lib/telegram';
import { sfx } from '../lib/sound';
import { useMe, useSession } from '../state/session';
import { Avatar } from './Avatar';
import { Logo } from './Logo';
import { cx } from './ui';

const TABS = [
  { to: '/', label: 'Главная', icon: House },
  { to: '/games', label: 'Игры', icon: Gamepad2 },
  { to: '/play', label: 'Играть', icon: Swords, center: true },
  { to: '/leaderboard', label: 'Рейтинг', icon: Trophy },
  { to: '/profile', label: 'Профиль', icon: User },
] as const;

const ROOT_PATHS = new Set<string>(TABS.map((t) => t.to));

export function AppShell({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const me = useMe();
  const { startParam, consumeStartParam } = useSession();

  // Telegram native BackButton on nested screens.
  useEffect(() => bindBackButton(!ROOT_PATHS.has(location.pathname), () => navigate(-1)), [location.pathname, navigate]);

  // Deep links: t.me/<bot>/<app>?startapp=room_ABC123 → straight into the room.
  useEffect(() => {
    if (!startParam) return;
    const m = /^room_([A-Z0-9]{6})$/.exec(startParam);
    if (m) navigate(`/room/${m[1]}`, { replace: true });
    consumeStartParam();
  }, [startParam, consumeStartParam, navigate]);

  // The game table is full-screen: no header, no bottom navigation.
  if (/^\/(bot\/(game|[a-z0-9]+\/play)|room\/)/.test(location.pathname)) {
    return (
      <div className="h-full">
        <div className="ca-backdrop" />
        {children}
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <div className="ca-backdrop" />
      <header className="safe-top sticky top-0 z-30">
        <div className="mx-auto flex max-w-lg items-center justify-between px-5 pt-3 pb-2">
          <NavLink to="/" aria-label="Главная">
            <Logo size="sm" />
          </NavLink>
          <NavLink to="/profile" className="glass flex items-center gap-2 rounded-full py-1 pr-3 pl-1" onClick={() => haptic.tap()}>
            <Avatar name={me.user.firstName} src={me.user.photoUrl} size={28} />
            <span className="text-xs font-bold text-accent tabular-nums">Ур. {me.user.level}</span>
          </NavLink>
        </div>
      </header>

      <main className="mx-auto w-full max-w-lg flex-1 px-5 pt-2 pb-32">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 14, filter: 'blur(4px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -8, filter: 'blur(4px)' }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            {children}
          </motion.div>
        </AnimatePresence>
      </main>

      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40" aria-label="Основная навигация">
        <div className="mx-auto mb-2 max-w-lg px-3">
          <div className="glass-strong flex items-end justify-around rounded-[28px] px-2 py-2">
            {TABS.map((t) => {
              const active = t.to === '/' ? location.pathname === '/' : location.pathname.startsWith(t.to);
              const Icon = t.icon;
              if ('center' in t && t.center) {
                return (
                  <NavLink key={t.to} to={t.to} onClick={() => { haptic.impact('medium'); sfx.card(); }} className="-mt-7 flex flex-col items-center" aria-label={t.label}>
                    <motion.span whileTap={{ scale: 0.9 }} className="bg-accent-gradient grid size-16 place-items-center rounded-[22px] text-on-accent shadow-[0_12px_30px_-8px_var(--ca-glow)] ring-4 ring-bg">
                      <Icon className="size-7" strokeWidth={2.4} />
                    </motion.span>
                    <span className={cx('mt-1 text-[10px] font-bold', active ? 'text-accent' : 'text-muted')}>{t.label}</span>
                  </NavLink>
                );
              }
              return (
                <NavLink key={t.to} to={t.to} onClick={() => { haptic.tap(); sfx.tap(); }} className="relative flex w-16 flex-col items-center gap-1 py-1.5" aria-label={t.label}>
                  {active && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-2xl bg-accent/12" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                  <Icon className={cx('relative size-[22px] transition-colors', active ? 'text-accent' : 'text-muted')} strokeWidth={active ? 2.4 : 2} />
                  <span className={cx('relative text-[10px] font-bold transition-colors', active ? 'text-accent' : 'text-muted')}>{t.label}</span>
                </NavLink>
              );
            })}
          </div>
        </div>
      </nav>
    </div>
  );
}
