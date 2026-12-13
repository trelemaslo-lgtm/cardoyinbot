import { motion } from 'framer-motion';
import { Check, Gift } from 'lucide-react';
import type { WalletResponse } from '@card-arena/shared-types';
import { useEffect, useState } from 'react';
import { api, errorText } from '../lib/api';
import { haptic } from '../lib/telegram';
import { sfx } from '../lib/sound';
import { useSession } from '../state/session';
import { Coins } from './Economy';
import { Button, Glass, cx } from './ui';
import { tr } from '../i18n';

/** Daily login bonus: a 7-day cycle; missing a day starts it again. Amounts come from the server. */
export function DailyBonus() {
  const { setWallet } = useSession();
  const [w, setW] = useState<WalletResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [got, setGot] = useState<number | null>(null);

  useEffect(() => {
    api.wallet().then((x) => { setW(x); setWallet(x); }).catch((e) => setError(errorText(e)));
  }, [setWallet]);

  if (error) return <Glass className="mt-4 p-4 text-sm text-danger">{error}</Glass>;
  if (!w) return <Glass className="mt-4 h-[132px] animate-pulse" />;

  const d = w.daily;
  const today = d.claimedToday ? d.streak : (d.nextDay ?? 1);
  const claim = async () => {
    setBusy(true);
    try {
      const x = await api.claimDaily();
      setW(x);
      setWallet(x);
      setGot(x.reward ?? null);
      haptic.notify('success');
      sfx.success();
    } catch (e) {
      haptic.notify('error');
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Glass className="relative mt-4 overflow-hidden p-4">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 font-extrabold"><Gift className="size-5 text-accent" /> {tr('Ежедневный бонус')}</p>
        {d.multiplier > 1 && <span className="rounded-full bg-[#f5c542]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#f5c542]">👑 ×{d.multiplier}</span>}
      </div>
      <div className="mt-3 grid grid-cols-7 gap-1">
        {d.rewards.map((r, i) => {
          const day = i + 1;
          const done = day < today || (day === today && d.claimedToday);
          const now = day === today && !d.claimedToday;
          return (
            <div
              key={day}
              className={cx(
                'flex flex-col items-center rounded-xl py-1.5 text-[10px] font-bold',
                now ? 'bg-accent-gradient text-on-accent shadow-[0_6px_18px_-6px_var(--ca-glow)]' : done ? 'bg-accent/15 text-accent' : 'bg-surface-strong text-muted',
                day === 7 && !now && !done && 'ring-1 ring-accent/40',
              )}
            >
              <span>{tr('Д{0}', { 0: day })}</span>
              {done ? <Check className="my-0.5 size-3.5" /> : <span className="text-[11px] tabular-nums">{r * d.multiplier}</span>}
            </div>
          );
        })}
      </div>
      <div className="mt-3">
        {d.claimedToday ? (
          <p className="text-center text-xs font-semibold text-muted">
            {got !== null ? (
              <motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="inline-flex items-center gap-1 text-base font-extrabold text-accent">
                + <Coins value={got} />
              </motion.span>
            ) : (
              tr('Возвращайтесь завтра за следующим бонусом')
            )}
          </p>
        ) : (
          <Button block className="h-11" loading={busy} onClick={() => void claim()} icon={<Gift className="size-5" />}>
            {tr('Забрать')} +{d.rewards[(d.nextDay ?? 1) - 1]! * d.multiplier} CC
          </Button>
        )}
      </div>
    </Glass>
  );
}
