import { Check, Crown, Lock, Sparkles } from 'lucide-react';
import { motion } from 'framer-motion';
import {
  AVATAR_FRAMES, CARD_SKINS, COIN_PACKS, PREMIUM_PLANS, TABLE_SKIN_INFO, TABLE_SKINS, TITLES,
  type AvatarFrame, type CardSkin, type CoinPackId, type PremiumPlanId, type SettingsPatch, type TableSkin, type TitleId,
} from '@card-arena/shared-types';
import { TiltCard } from '../components/TiltCard';
import { PlayingCard } from '@card-arena/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { Coins, PremiumBurst, TitleLabel } from '../components/Economy';
import { Button, Glass, PageHeader, Segmented, cx } from '../components/ui';
import { api, errorText } from '../lib/api';
import { itemInfo, itemStatus, premiumOf, type ItemKind } from '../lib/cosmetics';
import { haptic, openInvoice } from '../lib/telegram';
import { sfx } from '../lib/sound';
import { useMe, useSession } from '../state/session';
import { fmtDate, tr } from '../i18n';

type Tab = 'card_back' | 'table' | 'avatar_frame' | 'title';

const PERKS = [
  'Премиум-рубашки, столы, рамки и титулы',
  'Золотое имя и анимация входа в лобби',
  'Премиум-реакции за столом',
  'Ежедневный бонус ×2',
  '+50% CardCoin за онлайн-партии',
];

export function ShopPage() {
  const me = useMe();
  const { refresh, updateSettings, setWallet } = useSession();
  const [tab, setTab] = useState<Tab>('card_back');
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [burst, setBurst] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const premium = premiumOf(me);
  const endBurst = useCallback(() => setBurst(false), []);
  useEffect(() => {
    api.shop().then(setWallet).catch((e) => setError(errorText(e)));
    refresh().catch(() => undefined);
  }, [setWallet, refresh]);

  const ids: string[] =
    tab === 'card_back'
      ? CARD_SKINS.filter((id) => { const i = itemInfo('card_back', id); return i?.price || i?.premium; })
      : tab === 'table'
        ? TABLE_SKINS.filter((id) => { const i = itemInfo('table', id); return i?.price || i?.premium; })
        : tab === 'avatar_frame'
          ? AVATAR_FRAMES.filter((id) => id !== 'none')
          : TITLES.filter((id) => id !== 'none');

  const current = (kind: ItemKind) =>
    kind === 'card_back' ? me.settings.cardSkin : kind === 'table' ? me.settings.tableSkin : kind === 'avatar_frame' ? me.settings.avatarFrame : me.settings.title;

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      haptic.notify('error');
      setError(errorText(e));
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  };

  const buy = (id: string) =>
    run(id, async () => {
      const shop = await api.buyItem(id);
      setWallet(shop);
      await refresh();
      haptic.notify('success');
      sfx.success();
    });

  const equip = (kind: ItemKind, id: string) =>
    run(id, async () => {
      const patch: SettingsPatch =
        kind === 'card_back' ? { cardSkin: id as CardSkin } : kind === 'table' ? { tableSkin: id as TableSkin } : kind === 'avatar_frame' ? { avatarFrame: id as AvatarFrame } : { title: id as TitleId };
      await updateSettings(patch);
      sfx.card();
    });

  const [paying, setPaying] = useState<string | null>(null);
  const [paidNote, setPaidNote] = useState<string | null>(null);
  const buyCoins = async (pack: CoinPackId) => {
    setBusy(`pack:${pack}`);
    setError(null);
    setPaidNote(null);
    try {
      const { url } = await api.coinInvoice(pack);
      setBusy(null);
      const status = await openInvoice(url);
      if (status === 'failed') throw new Error('failed');
      if (status !== 'paid' && status !== 'pending') return;
      // Telegram tells the server about the payment separately: wait for the balance to change.
      setPaying(pack);
      const before = me.user.coins;
      for (let i = 0; i < 15; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const w = await api.wallet().catch(() => null);
        if (w && w.coins > before) {
          setWallet(w);
          setPaidNote(tr('Зачислено +{0} CC', { 0: w.coins - before }));
          haptic.notify('success');
          sfx.success();
          return;
        }
      }
      if (status === 'paid') setPaidNote(tr('Оплата прошла — монеты появятся через минуту'));
    } catch (e) {
      haptic.notify('error');
      setError(e instanceof Error && e.message === 'failed' ? tr('Оплата не прошла') : errorText(e));
    } finally {
      setBusy(null);
      setPaying(null);
    }
  };

  const buyPremium = (plan: PremiumPlanId) =>
    run(`plan:${plan}`, async () => {
      const shop = await api.buyPremium(plan);
      setWallet(shop);
      await refresh();
      haptic.notify('success');
      sfx.success();
      setBurst(true);
    });

  const ask = (key: string, action: () => void) => {
    if (confirm === key) action();
    else {
      haptic.tap();
      setConfirm(key);
    }
  };

  return (
    <div ref={top}>
      <PageHeader title={tr('Магазин')} subtitle={tr('Оформление за CardCoin')} right={<Glass className="rounded-full px-3 py-1.5"><Coins value={me.user.coins} size="lg" /></Glass>} />
      {error && <p role="alert" className="mb-3 rounded-2xl bg-danger/15 px-4 py-2.5 text-sm font-semibold text-danger">{error}</p>}

      <motion.div className="ca-premium-card relative overflow-hidden rounded-3xl p-5" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div className="ca-back-shine pointer-events-none absolute inset-0 opacity-40" />
        <div className="relative flex items-center gap-3">
          <motion.span
            className="grid size-12 place-items-center rounded-2xl bg-[#f5c542]/15 text-3xl ring-1 ring-[#f5c542]/40"
            animate={{ rotate: [0, -8, 8, 0], y: [0, -3, 0] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          >
            👑
          </motion.span>
          <div className="min-w-0 flex-1">
            <p className="ca-premium-name text-2xl font-black">{tr('Премиум')}</p>
            <p className="text-xs font-semibold text-[#fff7e0]/75">
              {premium ? tr('Активен до {0}', { 0: fmtDate(me.user.premiumUntil!, { day: true, time: true }) }) : tr('Покупается за CardCoin')}
            </p>
          </div>
        </div>
        <ul className="relative mt-4 space-y-1.5 text-sm">
          {PERKS.map((p) => (
            <li key={p} className="flex items-center gap-2"><Sparkles className="size-4 flex-none text-[#f5c542]" /> {tr(p)}</li>
          ))}
        </ul>
        <div className="relative mt-4 grid grid-cols-2 gap-2">
          {PREMIUM_PLANS.map((p) => {
            const key = `plan:${p.id}`;
            const short = me.user.coins < p.price;
            return (
              <button
                key={p.id}
                type="button"
                disabled={busy !== null || short}
                onClick={() => ask(key, () => void buyPremium(p.id))}
                className={cx(
                  'flex flex-col items-center rounded-2xl px-3 py-2.5 font-bold transition-transform active:scale-95 disabled:opacity-45',
                  confirm === key ? 'bg-[#fff7cc] text-[#3b2a03]' : 'bg-gradient-to-b from-[#f9dc7c] to-[#c8931d] text-[#2a1d05]',
                )}
              >
                <span className="text-sm">{confirm === key ? tr('Подтвердить?') : premium ? tr('+{0} дней', { 0: p.days }) : tr('{0} дней', { 0: p.days })}</span>
                <Coins value={p.price} size="sm" className="text-xs" />
              </button>
            );
          })}
        </div>
        {me.user.coins < PREMIUM_PLANS[0].price && (
          <p className="relative mt-2 text-center text-[11px] text-[#fff7e0]/70">{tr('CardCoin: ежедневный бонус, онлайн-партии, достижения или пополнение ниже')}</p>
        )}
      </motion.div>

      <div className="mt-6 mb-3 flex items-end justify-between">
        <h2 className="text-xs font-bold tracking-[0.18em] text-muted uppercase">{tr('Пополнить CardCoin')}</h2>
        <span className="text-[11px] font-semibold text-muted">{tr('оплата Telegram Stars ⭐')}</span>
      </div>
      {paidNote && <p role="status" className="mb-3 rounded-2xl bg-accent/15 px-4 py-2.5 text-sm font-bold text-accent">{paidNote}</p>}
      <div className="grid grid-cols-3 gap-2">
        {COIN_PACKS.map((p, i) => (
          <motion.button
            key={p.id}
            type="button"
            whileTap={{ scale: 0.95 }}
            disabled={busy !== null || paying !== null}
            onClick={() => void buyCoins(p.id)}
            aria-label={tr('{0} CardCoin за {1} Stars', { 0: p.coins, 1: p.stars })}
            className={cx('glass relative flex flex-col items-center rounded-2xl px-1 pt-3 pb-2 disabled:opacity-60', i === COIN_PACKS.length - 1 && 'ring-1 ring-[#f5c542]/60')}
          >
            {p.bonus > 0 && <span className="absolute -top-2 rounded-full bg-danger px-1.5 text-[10px] font-extrabold text-white">+{p.bonus}%</span>}
            <CoinStack n={i + 2} />
            <Coins value={p.coins} className="mt-1 text-sm" />
            <span className="mt-1.5 w-full rounded-xl bg-accent-gradient py-1 text-center text-xs font-extrabold text-on-accent">
              {busy === `pack:${p.id}` || paying === p.id ? '…' : `⭐ ${p.stars}`}
            </span>
          </motion.button>
        ))}
      </div>

      <div className="mt-5">
        <Segmented
          size="sm"
          value={tab}
          onChange={(t) => { setTab(t); setConfirm(null); }}
          options={[
            { value: 'card_back', label: tr('Рубашки') },
            { value: 'table', label: tr('Столы') },
            { value: 'avatar_frame', label: tr('Рамки') },
            { value: 'title', label: tr('Титулы') },
          ]}
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        {ids.map((id) => {
          const info = itemInfo(tab, id)!;
          const status = itemStatus(me, tab, id);
          const worn = current(tab) === id;
          const key = `buy:${id}`;
          return (
            <Glass key={id} className={cx('relative flex flex-col items-center px-3 pt-4 pb-3', worn && 'outline-2 outline-solid outline-accent')}>
              {info.premium && <span className="absolute top-2 left-2 text-sm" title={tr('Премиум')}>👑</span>}
              <div className="grid h-[86px] place-items-center">
                {tab === 'card_back' && <TiltCard radius={5}><PlayingCard faceDown skin={id as CardSkin} width={58} /></TiltCard>}
                {tab === 'table' && (
                  <span className="grid h-[70px] w-[120px] place-items-center rounded-2xl ring-1 ring-white/15" style={{ background: `radial-gradient(110% 90% at 50% 0%, ${TABLE_SKIN_INFO[id as TableSkin].color}, #07070a 120%)` }}>
                    <PlayingCard faceDown skin={me.settings.cardSkin} width={30} />
                  </span>
                )}
                {tab === 'avatar_frame' && <Avatar name={me.user.firstName} src={me.user.photoUrl} size={60} frame={id} />}
                {tab === 'title' && (
                  <div className="flex flex-col items-center gap-1.5">
                    <span className="text-sm font-bold">{me.user.firstName}</span>
                    <TitleLabel id={id} />
                  </div>
                )}
              </div>
              <p className="mt-2 text-center text-sm leading-tight font-bold">{tr(info.title)}</p>
              <div className="mt-2 w-full">
                {status === 'ok' ? (
                  worn ? (
                    <span className="flex h-9 items-center justify-center gap-1 text-xs font-bold text-accent"><Check className="size-4" /> {tr('Надето')}</span>
                  ) : (
                    <Button variant="secondary" block className="h-9 text-sm" loading={busy === id} onClick={() => void equip(tab, id)}>{tr('Надеть')}</Button>
                  )
                ) : status === 'not_owned' ? (
                  <Button
                    block
                    className="h-9 px-2 text-sm"
                    loading={busy === id}
                    disabled={busy !== null || me.user.coins < (info.price ?? 0)}
                    onClick={() => ask(key, () => void buy(id))}
                  >
                    {confirm === key ? tr('Купить?') : <Coins value={info.price ?? 0} size="sm" />}
                  </Button>
                ) : status === 'premium_required' ? (
                  <button type="button" onClick={() => top.current?.scrollIntoView({ behavior: 'smooth' })} className="flex h-9 w-full items-center justify-center gap-1 rounded-2xl bg-[#f5c542]/15 text-xs font-bold text-[#f5c542]">
                    <Crown className="size-4" /> {tr('С Премиумом')}
                  </button>
                ) : (
                  <span className="flex h-9 items-center justify-center gap-1 text-xs font-bold text-muted"><Lock className="size-3.5" /> {tr('с {0} уровня', { 0: info.minLevel })}</span>
                )}
              </div>
            </Glass>
          );
        })}
      </div>

      <p className="mt-6 px-2 text-center text-xs leading-relaxed text-muted">
        {tr('CardCoin тратится только на оформление и Премиум. Его нельзя передать другому игроку, вывести или поставить на кон — на результат партий он не влияет.')}
      </p>

      <PremiumBurst show={burst} title={tr('Премиум')} subtitle={tr('Добро пожаловать в клуб!')} onDone={endBurst} />
    </div>
  );
}

/** A little pile of gold coins: bigger packs, taller piles (decorative). */
function CoinStack({ n }: { n: number }) {
  const piles = n > 4 ? [Math.ceil(n / 2), Math.floor(n / 2)] : [n];
  return (
    <span className="flex h-9 items-end justify-center gap-0.5" aria-hidden>
      {piles.map((count, p) => (
        <span key={p} className="relative w-7" style={{ height: 10 + (count - 1) * 4 }}>
          {Array.from({ length: count }, (_, i) => (
            <motion.span
              key={i}
              className="ca-coin absolute left-0 h-[10px] w-7 rounded-[50%]"
              style={{ bottom: i * 4 }}
              initial={{ y: -14, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.15 + (p * count + i) * 0.04, type: 'spring', stiffness: 500, damping: 22 }}
            />
          ))}
        </span>
      ))}
    </span>
  );
}
