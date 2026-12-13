import { motion } from 'framer-motion';
import { ChevronRight, Gamepad2, Gift, Plus, Settings, ShoppingBag, Swords, Trophy, User, Users, Crown, X } from 'lucide-react';
import { useState } from 'react';
import { DailyBonus } from '../components/DailyBonus';
import { REFERRAL_REWARD, REFERRAL_WELCOME } from '@card-arena/shared-types';
import { leagueForRating } from '@card-arena/shared-types';
import { Link, useNavigate } from 'react-router';
import { CardFan } from '../components/CardFan';
import { LevelBar } from '../components/LevelBar';
import { Button, Glass, SectionTitle } from '../components/ui';
import { haptic } from '../lib/telegram';
import { useMe } from '../state/session';
import { tr } from '../i18n';

const TILES = [
  { to: '/shop', label: tr('Магазин'), hint: tr('Премиум и оформление'), icon: ShoppingBag },
  { to: '/invite', label: tr('Пригласить'), hint: tr('+{0} CC за друга', { 0: REFERRAL_REWARD }), icon: Gift },
  { to: '/games', label: tr('Игры'), hint: tr('4 классические игры'), icon: Gamepad2 },
  { to: '/friends', label: tr('Друзья'), hint: tr('Пригласить и играть'), icon: Users },
  { to: '/tournaments', label: tr('Турниры'), hint: tr('Сетки и призы'), icon: Crown },
  { to: '/leaderboard', label: tr('Рейтинг'), hint: tr('Лучшие игроки'), icon: Trophy },
  { to: '/profile', label: tr('Профиль'), hint: tr('Статистика'), icon: User },
  { to: '/settings', label: tr('Настройки'), hint: tr('Тема, звук, карты'), icon: Settings },
] as const;

function greeting() {
  const h = new Date().getHours();
  if (h < 6) return tr('Доброй ночи');
  if (h < 12) return tr('Доброе утро');
  if (h < 18) return tr('Добрый день');
  return tr('Добрый вечер');
}

export function HomePage() {
  const me = useMe();
  const navigate = useNavigate();
  const bestRating = Math.max(...me.stats.map((s) => s.rating), 1000);
  const league = leagueForRating(bestRating);
  const totalWins = me.stats.reduce((a, s) => a + s.wins, 0);
  const totalPlayed = me.stats.reduce((a, s) => a + s.played, 0);
  const [welcome, setWelcome] = useState(() => sessionStorage.getItem('ca:ref-welcome') === '1');

  return (
    <div>
      <p className="text-sm text-muted">{greeting()},</p>
      <h1 className="text-[30px] leading-tight font-extrabold tracking-tight">{me.user.firstName}</h1>

      <Glass strong className="relative mt-5 overflow-hidden px-5 pt-6 pb-5">
        <div className="pointer-events-none absolute -top-16 left-1/2 h-48 w-72 -translate-x-1/2 rounded-full bg-accent/20 blur-3xl" />
        <CardFan skin={me.settings.cardSkin} fourColor={me.settings.fourColorSuits} />
        <div className="relative mt-1 grid grid-cols-2 gap-3">
          <Button onClick={() => navigate('/play')} icon={<Swords className="size-5" />}>
            {tr('Играть')}
          </Button>
          <Button variant="secondary" onClick={() => navigate('/create')} icon={<Plus className="size-5" />}>
            {tr('Комната')}
          </Button>
        </div>
      </Glass>

      {welcome && (
        <Glass className="mt-4 flex items-start gap-3 p-4 ring-1 ring-accent/40">
          <Gift className="mt-0.5 size-6 flex-none text-accent" />
          <p className="flex-1 text-sm leading-snug">
            <b>{tr('Вас пригласил друг!')}</b> {tr('Сыграйте первую онлайн-партию и получите {0} CC.', { 0: REFERRAL_WELCOME })}
          </p>
          <button type="button" aria-label={tr('Закрыть')} onClick={() => { sessionStorage.removeItem('ca:ref-welcome'); setWelcome(false); }} className="text-muted">
            <X className="size-4" />
          </button>
        </Glass>
      )}

      <DailyBonus />

      <Glass className="mt-4 flex items-center gap-4 p-4" whileTap={{ scale: 0.98 }} onClick={() => { haptic.tap(); navigate('/profile'); }} role="button">
        <div className="grid size-12 place-items-center rounded-2xl bg-accent/12 text-accent ring-1 ring-accent/25">
          <Crown className="size-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex items-baseline justify-between">
            <span className="font-bold">{tr('Лига:')} {tr(league.title)}</span>
            <span className="text-xs text-muted tabular-nums">{totalWins} {tr('побед ·')} {totalPlayed} {tr('игр')}</span>
          </div>
          <LevelBar xp={me.user.xp} />
        </div>
      </Glass>

      <SectionTitle>{tr('Разделы')}</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        {TILES.map((t, i) => (
          <motion.div key={t.to} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.04 * i }}>
            <Link to={t.to} onClick={() => haptic.tap()} className="glass group flex h-full flex-col rounded-3xl p-4 transition-transform active:scale-[0.97]">
              <span className="mb-3 grid size-10 place-items-center rounded-xl bg-accent/12 text-accent">
                <t.icon className="size-5" />
              </span>
              <span className="flex items-center justify-between font-bold">
                {t.label}
                <ChevronRight className="size-4 text-muted transition-transform group-active:translate-x-0.5" />
              </span>
              <span className="mt-0.5 text-xs text-muted">{t.hint}</span>
            </Link>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
