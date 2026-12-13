import { Check, Copy, Gift, Send, UserPlus, Users } from 'lucide-react';
import { REFERRAL_REWARD, REFERRAL_WELCOME, type WalletResponse } from '@card-arena/shared-types';
import { useEffect, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { Coins } from '../components/Economy';
import { Button, Glass, PageHeader, SectionTitle, Skeleton } from '../components/ui';
import { api, errorText } from '../lib/api';
import { haptic, miniAppLink, shareInvite } from '../lib/telegram';
import { useMe } from '../state/session';
import { fmtDate, tr } from '../i18n';

export function InvitePage() {
  const me = useMe();
  const [w, setW] = useState<WalletResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    api.wallet().then(setW).catch((e) => setError(errorText(e)));
  }, []);

  const code = w?.referral.code ?? me.user.refCode;
  const param = `ref_${code}`;
  const link = miniAppLink(param);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      haptic.notify('success');
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <div>
      <PageHeader title={tr('Пригласить друзей')} subtitle={tr('Играйте вместе и получайте CardCoin')} />
      {error && <p role="alert" className="mb-3 rounded-2xl bg-danger/15 px-4 py-2.5 text-sm font-semibold text-danger">{error}</p>}

      <Glass strong className="relative overflow-hidden p-5 text-center">
        <div className="pointer-events-none absolute -top-16 left-1/2 h-40 w-64 -translate-x-1/2 rounded-full bg-accent/25 blur-3xl" />
        <Gift className="relative mx-auto size-10 text-accent" />
        <p className="relative mt-2 text-lg font-extrabold">{tr('Вам')} <Coins value={REFERRAL_REWARD} size="lg" className="align-middle" /> {tr('за каждого друга')}</p>
        <p className="relative mt-1 text-sm text-muted">{tr('Друг тоже получит {0} CC', { 0: REFERRAL_WELCOME })}</p>
        <div className="relative mt-4 flex items-center gap-2 rounded-2xl bg-surface-strong px-3 py-2 text-left">
          <span className="min-w-0 flex-1 truncate text-xs font-semibold text-muted">{link}</span>
          <button type="button" onClick={() => void copy()} aria-label={tr('Скопировать ссылку')} className="grid size-9 place-items-center rounded-xl text-accent">
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          </button>
        </div>
        <Button className="relative mt-3" block icon={<Send className="size-5" />} onClick={() => shareInvite(param, tr('Сыграем в карты в CARD ARENA? Дурак, Козёл, 108 и Тысяча 🃏'))}>
          {tr('Отправить в Telegram')}
        </Button>
      </Glass>

      <div className="mt-4 grid grid-cols-3 gap-3">
        {[
          { label: tr('Пришли'), value: w ? String(w.referral.invited) : '…' },
          { label: tr('Сыграли'), value: w ? String(w.referral.rewarded) : '…' },
          { label: tr('Заработано'), value: w ? <Coins value={w.referral.earned} /> : '…' },
        ].map((s) => (
          <Glass key={s.label} className="p-3 text-center">
            <p className="text-xl font-extrabold text-accent tabular-nums">{s.value}</p>
            <p className="text-[11px] text-muted">{s.label}</p>
          </Glass>
        ))}
      </div>

      <SectionTitle>{tr('Как это работает')}</SectionTitle>
      <Glass className="space-y-3 p-4 text-sm">
        {[
          { icon: Send, text: tr('Отправьте ссылку другу, который ещё не играл в CARD ARENA') },
          { icon: UserPlus, text: tr('Друг открывает игру по вашей ссылке') },
          { icon: Gift, text: tr('Когда он сыграет первую онлайн-партию, вы получите {0} CC, а он — {1} CC', { 0: REFERRAL_REWARD, 1: REFERRAL_WELCOME }) },
        ].map((s, i) => (
          <div key={i} className="flex items-start gap-3">
            <span className="grid size-8 flex-none place-items-center rounded-xl bg-accent/12 text-accent"><s.icon className="size-4" /></span>
            <p className="pt-1 leading-snug">{s.text}</p>
          </div>
        ))}
        <p className="text-xs text-muted">{tr('Награда — до 50 друзей. Засчитываются только новые аккаунты.')}</p>
      </Glass>

      <SectionTitle right={<Users className="size-4 text-muted" />}>{tr('Ваши друзья')}</SectionTitle>
      {!w ? (
        <Skeleton className="h-24" />
      ) : w.referral.friends.length === 0 ? (
        <p className="text-sm text-muted">{tr('Пока никого — отправьте ссылку первому другу.')}</p>
      ) : (
        <Glass className="divide-y divide-line overflow-hidden">
          {w.referral.friends.map((f, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-2.5">
              <Avatar name={f.firstName} src={f.photoUrl} size={34} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{f.firstName}</p>
                <p className="text-xs text-muted">{fmtDate(f.joinedAt, { day: true })}</p>
              </div>
              {f.rewarded ? <Coins value={REFERRAL_REWARD} className="text-sm text-accent" /> : <span className="text-xs font-bold text-muted">{tr('ждём первую игру')}</span>}
            </div>
          ))}
        </Glass>
      )}
    </div>
  );
}
