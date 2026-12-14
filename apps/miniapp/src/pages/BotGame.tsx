import { AnimatePresence, motion } from 'framer-motion';
import { Home, RotateCcw, Trophy } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Button, Glass } from '../components/ui';
import { DurakTable } from '../game/DurakTable';
import { HUMAN, useBotGame, type BotGameConfig } from '../game/useBotGame';
import { haptic } from '../lib/telegram';
import { sfx } from '../lib/sound';
import { useMe } from '../state/session';
import { WinEffect } from '../game/WinEffect';
import { tr } from '../i18n';

function readConfig(p: URLSearchParams): BotGameConfig {
  const n = Number(p.get('n'));
  return {
    variant: p.get('variant') === 'perevodnoy' ? 'perevodnoy' : 'podkidnoy',
    opponents: Number.isInteger(n) && n >= 1 && n <= 5 ? n : 1,
    level: p.get('level') === 'easy' ? 'easy' : 'normal',
    firstBoutLimit: p.get('first') === '6' ? 6 : 5,
    throwIn: p.get('throwIn') === 'neighbors' ? 'neighbors' : 'all',
  };
}

export function BotGamePage() {
  const me = useMe();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const config = useMemo(() => readConfig(params), [params]);
  const game = useBotGame(config);
  const { view, names } = game;
  const finished = view.phase === 'finished';
  const iLost = finished && view.loser === HUMAN;
  const draw = finished && view.loser === null;

  useEffect(() => {
    if (!finished) return;
    if (iLost) haptic.notify('error');
    else {
      haptic.notify('success');
      sfx.success();
    }
  }, [finished, iLost]);

  return (
    <div className="relative mx-auto flex h-dvh max-w-lg flex-col overflow-hidden px-3">
      <div className="safe-top flex items-center justify-between pt-2 text-xs font-bold text-muted">
        <span>{tr('Дурак ·')} {config.variant === 'perevodnoy' ? tr('переводной') : tr('подкидной')}</span>
        <button type="button" onClick={() => navigate('/bot')} className="rounded-full px-3 py-1 text-accent">
          {tr('Выйти')}
        </button>
      </div>

      <DurakTable game={game} skin={me.settings.cardSkin} fourColor={me.settings.fourColorSuits} />

      <AnimatePresence>
        {finished && (
          <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/55 px-6 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            {!iLost && !draw && <WinEffect kind={me.settings.winEffect} />}
            <Glass strong className="w-full max-w-sm p-6 text-center" initial={{ scale: 0.85, y: 20 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 22 }}>
              <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-accent/15 text-accent">
                <Trophy className="size-8" />
              </div>
              <h2 className="mt-4 text-2xl font-extrabold">{draw ? tr('Ничья') : iLost ? tr('Вы — дурак 🃏') : tr('Победа!')}</h2>
              <p className="mt-1 text-sm text-muted">
                {draw ? tr('Последние карты ушли одновременно') : iLost ? tr('Повезёт в следующий раз') : tr('Дурак — {0}', { 0: names[view.loser!] })}
              </p>
              <ol className="mt-4 space-y-1 text-left text-sm">
                {view.finishedOrder.map((seat, i) => (
                  <li key={seat} className="flex justify-between rounded-xl bg-surface px-3 py-1.5">
                    <span>{i + 1}. {names[seat]}</span>
                    <span className="text-muted">{tr('вышел')}</span>
                  </li>
                ))}
                {view.loser !== null && (
                  <li className="flex justify-between rounded-xl bg-danger/15 px-3 py-1.5 font-bold text-danger">
                    <span>{names[view.loser]}</span>
                    <span>{tr('дурак')}</span>
                  </li>
                )}
              </ol>
              <div className="mt-5 grid grid-cols-2 gap-2">
                <Button variant="secondary" icon={<Home className="size-4" />} onClick={() => navigate('/bot')}>{tr('Меню')}</Button>
                <Button icon={<RotateCcw className="size-4" />} onClick={game.restart}>{tr('Ещё раз')}</Button>
              </div>
            </Glass>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
