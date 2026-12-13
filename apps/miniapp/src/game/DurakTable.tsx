import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { Crown, Hand, Layers, RotateCcw, Shield, Swords } from 'lucide-react';
import { PlayingCard } from '@card-arena/ui';
import type { Card, durak } from '@card-arena/game-engines';
import type { CardSkin } from '@card-arena/shared-types';
import { useEffect, useMemo, useState } from 'react';
import { Button, cx } from '../components/ui';
import { haptic } from '../lib/telegram';
import { CARD, key, same, sortHand, SUIT_NAME, SUIT_SYMBOL, uiRank } from './cards';
import { useDealIn } from './useDealIn';
import type { Bubble } from './useBotGame';
import { SeatDecor, SeatIcon, SeatName } from './parts';
import { tr } from '../i18n';

/** What the Durak table needs: the local bot game or an online room provide the same shape. */
export interface DurakGame {
  view: durak.DurakView;
  names: string[];
  bubbles: Record<number, Bubble>;
  thinking: number | null;
  error: string | null;
  attack: (card: Card) => void;
  defend: (attackIndex: number, card: Card) => void;
  transfer: (card: Card) => void;
  take: () => void;
  pass: () => void;
}
type Game = DurakGame;



function Opponent({ game, seat }: { game: Game; seat: number }) {
  const { view, names, bubbles, thinking } = game;
  const p = view.players[seat]!;
  const place = view.finishedOrder.indexOf(seat);
  const role = p.out ? tr('Вышел · {0}', { 0: place + 1 }) : seat === view.defender ? (view.taking ? tr('Берёт') : tr('Отбивается')) : seat === view.attacker ? tr('Ходит') : null;
  const bubble = bubbles[seat];
  const active = thinking === seat;
  return (
    <div className="relative flex w-[68px] flex-col items-center">
      <AnimatePresence>
        {bubble && (
          <motion.span
            key={bubble.text}
            initial={{ opacity: 0, y: 6, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            className={cx(
              'absolute -top-3 z-20 rounded-full px-2 py-0.5 text-[10px] font-extrabold shadow',
              bubble.tone === 'warn' ? 'bg-danger text-white' : bubble.tone === 'good' ? 'bg-accent text-on-accent' : 'bg-surface-strong text-ink ring-1 ring-line',
            )}
          >
            {bubble.text}
          </motion.span>
        )}
      </AnimatePresence>
      <div
        className={cx(
          'relative grid size-11 place-items-center rounded-full bg-surface-strong ring-2 transition-all',
          active ? 'ring-accent shadow-[0_0_18px_var(--ca-glow)] ca-pulse' : seat === view.defender ? 'ring-danger/70' : 'ring-line',
          p.out && 'opacity-50',
        )}
      >
        <SeatIcon name={names[seat]!} className="size-5 text-accent" />
        <SeatDecor name={names[seat]!} />
      </div>
      <SeatName name={names[seat]!} />
      <div className="mt-0.5 flex h-5 items-center">
        {p.cards > 0 ? (
          <span className="flex items-center gap-1 text-[11px] font-semibold text-muted tabular-nums">
            <Layers className="size-3" /> {p.cards}
          </span>
        ) : (
          <Crown className="size-3.5 text-accent" />
        )}
      </div>
      {role && (
        <span className={cx('rounded-full px-1.5 text-[9px] font-bold tracking-wide uppercase', seat === view.defender ? 'bg-danger/15 text-danger' : 'bg-accent/15 text-accent')}>
          {role}
        </span>
      )}
    </div>
  );
}

function DeckPile({ game, skin }: { game: Game; skin: CardSkin }) {
  const { view } = game;
  return (
    <div className="flex w-[78px] flex-col items-center">
      <div className="relative h-[84px] w-[78px]">
        {view.trumpCard && (
          <div className="absolute top-3 left-4" style={{ transform: 'rotate(90deg)' }}>
            <PlayingCard suit={view.trumpCard.suit} rank={uiRank(view.trumpCard)} width={48} />
          </div>
        )}
        {view.deckCount > 1 && (
          <div className="absolute top-0 left-0">
            <PlayingCard faceDown skin={skin} width={48} style={{ position: 'absolute', transform: 'translate(2px,2px)' }} />
            <PlayingCard faceDown skin={skin} width={48} />
          </div>
        )}
      </div>
      <span className="text-[11px] font-bold text-muted tabular-nums">
        {view.deckCount > 0 ? tr('{0} в колоде', { 0: view.deckCount }) : tr('колода пуста')}
      </span>
      <span className="text-[11px] font-extrabold text-accent">
        {tr('Козырь')} {SUIT_SYMBOL[view.trump]} {SUIT_NAME[view.trump]}
      </span>
    </div>
  );
}

function statusText(game: Game): string {
  const { view, names, thinking } = game;
  if (view.phase === 'finished') return '';
  if (view.players[view.me]!.out) return tr('Вы вышли из игры — доигрывают остальные');
  const l = view.legal;
  if (view.defender === view.me) {
    if (view.taking) return tr('Вы берёте — соперники подкидывают');
    if (l.canTake) return view.legal.transfer.length ? tr('Отбивайтесь, переводите или берите') : tr('Отбивайтесь или берите');
    return tr('Вы отбились — ждём соперников');
  }
  if (view.attacker === view.me && view.table.length === 0) return tr('Ваш ход — выберите карту');
  if (l.canPass) {
    const allCovered = view.table.every((t) => t.defense);
    if (view.taking) return tr('Соперник берёт — подкиньте или нажмите «Пас»');
    return allCovered ? tr('Подкиньте карту или нажмите «Бито»') : tr('Можно подкинуть');
  }
  if (thinking !== null) return tr('{0} думает…', { 0: names[thinking] });
  return tr('Ход: {0} → {1}', { 0: names[view.attacker], 1: names[view.defender] });
}

export function DurakTable({ game, skin, fourColor }: { game: Game; skin: CardSkin; fourColor: boolean }) {
  const { view } = game;
  const [selected, setSelected] = useState<Card | null>(null);
  const hand = useMemo(() => sortHand(view.hand, view.trump), [view.hand, view.trump]);
  const l = view.legal;

  // Drop a stale selection whenever it is no longer playable.
  useEffect(() => {
    if (selected && !view.hand.some((c) => same(c, selected))) setSelected(null);
  }, [view.hand, selected]);
  useEffect(() => setSelected(null), [view.boutNo, view.defender]);

  const defendTargets = (c: Card) => l.defend.filter((d) => d.cards.some((x) => same(x, c))).map((d) => d.attackIndex);
  const isPlayable = (c: Card) =>
    l.attack.some((x) => same(x, c)) || l.transfer.some((x) => same(x, c)) || defendTargets(c).length > 0;

  const onCard = (c: Card) => {
    if (l.attack.some((x) => same(x, c))) return game.attack(c);
    const targets = defendTargets(c);
    const canTransfer = l.transfer.some((x) => same(x, c));
    if (targets.length === 1 && !canTransfer) return game.defend(targets[0]!, c);
    if (targets.length === 0 && canTransfer) return game.transfer(c);
    if (targets.length > 0 || canTransfer) {
      haptic.tap();
      setSelected((s) => (s && same(s, c) ? null : c));
      return;
    }
    haptic.notify('warning');
  };

  const onTableCard = (attackIndex: number) => {
    if (!selected) return;
    if (defendTargets(selected).includes(attackIndex)) {
      game.defend(attackIndex, selected);
      setSelected(null);
    }
  };

  const others = view.players.map((_, i) => (view.me + 1 + i) % view.players.length).slice(0, view.players.length - 1);
  const myTurnToAct = l.attack.length > 0 || l.defend.length > 0 || l.transfer.length > 0 || l.canTake || l.canPass;
  const passLabel = view.taking ? tr('Пас') : view.table.length > 0 && view.table.every((t) => t.defense) ? tr('Бито') : tr('Пас');

  // Fan the hand so it always fits the screen width.
  const HAND_W = CARD.hand();
  const TABLE_W = CARD.table();
  const maxWidth = Math.min(typeof window !== 'undefined' ? window.innerWidth : 390, 512) - 16;
  const step = hand.length > 1 ? Math.min(HAND_W + 4, (maxWidth - HAND_W) / (hand.length - 1)) : 0;
  const delay = useDealIn(hand.map(key));

  return (
    <LayoutGroup>
      <div className="flex min-h-0 flex-1 flex-col">
        {/* opponents */}
        <div className="flex flex-wrap justify-center gap-x-2 gap-y-3 pt-4">
          {others.map((seat) => (
            <Opponent key={seat} game={game} seat={seat} />
          ))}
        </div>

        {/* deck + table + discard */}
        <div className="relative mt-3 flex min-h-0 flex-1 items-start gap-2 overflow-hidden">
          <DeckPile game={game} skin={skin} />
          <div className="flex flex-1 flex-wrap content-start justify-center gap-x-3 gap-y-5 pt-1">
            <AnimatePresence>
              {view.table.map((t, i) => {
                const target = selected ? defendTargets(selected).includes(i) : false;
                return (
                  <motion.div
                    key={key(t.attack)}
                    layout
                    exit={{ opacity: 0, x: view.lastBout?.result === 'taken' ? 0 : 90, y: view.lastBout?.result === 'taken' ? 60 : -20, rotate: 20, transition: { duration: 0.35 } }}
                    className="relative"
                    style={{ width: TABLE_W + 14, height: TABLE_W * 1.4 + 18 }}
                    onClick={() => onTableCard(i)}
                    data-attack-target={target || undefined}
                  >
                    <motion.div layoutId={key(t.attack)} initial={{ opacity: 0, y: -60, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }}>
                      <PlayingCard
                        suit={t.attack.suit}
                        rank={uiRank(t.attack)}
                        width={TABLE_W}
                        fourColor={fourColor}
                        className={cx(target && 'outline-3 outline-solid outline-accent')}
                      />
                    </motion.div>
                    {t.defense && (
                      <motion.div
                        layoutId={key(t.defense)}
                        initial={{ opacity: 0, y: 60 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="absolute top-[16px] left-[14px]"
                        style={{ rotate: 10 }}
                      >
                        <PlayingCard suit={t.defense.suit} rank={uiRank(t.defense)} width={TABLE_W} fourColor={fourColor} />
                      </motion.div>
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>
            {view.table.length === 0 && view.phase === 'playing' && (
              <p className="mt-16 text-center text-xs text-muted">{tr('Стол пуст')}</p>
            )}
          </div>
          <div className="flex w-[52px] flex-col items-center pt-2">
            {view.discardCount > 0 && (
              <>
                <div className="relative h-[60px] w-[44px]">
                  <PlayingCard faceDown skin={skin} width={36} style={{ position: 'absolute', transform: 'rotate(-14deg)' }} />
                  <PlayingCard faceDown skin={skin} width={36} style={{ position: 'absolute', transform: 'rotate(9deg) translate(4px,2px)' }} />
                </div>
                <span className="text-[10px] font-bold text-muted">{tr('бито')} {view.discardCount}</span>
              </>
            )}
          </div>
        </div>

        {/* status + actions */}
        <div className="mt-2 flex flex-col items-center gap-2 px-2">
          <AnimatePresence mode="wait">
            <motion.p
              key={game.error ?? statusText(game)}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              role={game.error ? 'alert' : 'status'}
              className={cx('min-h-5 text-center text-sm font-semibold', game.error ? 'text-danger' : 'text-ink')}
            >
              {game.error ?? statusText(game)}
            </motion.p>
          </AnimatePresence>
          <div className="flex min-h-12 gap-2">
            {l.canTake && (
              <Button variant="secondary" className="h-11 border border-danger/40 text-danger" icon={<Hand className="size-4" />} onClick={() => game.take()}>
                {tr('Беру')}
              </Button>
            )}
            {selected && l.transfer.some((x) => same(x, selected)) && (
              <Button className="h-11" icon={<RotateCcw className="size-4" />} onClick={() => game.transfer(selected)}>
                {tr('Перевести')}
              </Button>
            )}
            {l.canPass && (
              <Button className="h-11" icon={view.taking ? <Swords className="size-4" /> : <Shield className="size-4" />} onClick={() => game.pass()}>
                {passLabel}
              </Button>
            )}
          </div>
          {selected && defendTargets(selected).length > 1 && <p className="text-xs text-muted">{tr('Нажмите на карту на столе, которую хотите побить')}</p>}
        </div>

        {/* hand */}
        <div className="safe-bottom relative mt-1 flex justify-center pb-2" style={{ height: Math.round(HAND_W * 1.4) + 30 }} aria-label={tr('Ваши карты')}>
          <div className="relative h-full" style={{ width: hand.length ? HAND_W + step * (hand.length - 1) : 0 }}>
            <AnimatePresence>
              {hand.map((c, i) => {
                const playable = myTurnToAct && isPlayable(c);
                const isSel = selected !== null && same(selected, c);
                const mid = (hand.length - 1) / 2;
                return (
                  <motion.button
                    key={key(c)}
                    layoutId={key(c)}
                    type="button"
                    onClick={() => onCard(c)}
                    data-playable={playable || undefined}
                    initial={{ opacity: 0, y: -260, x: (mid - i) * step, scale: 0.55, rotate: -25 }}
                    animate={{ opacity: 1, x: 0, scale: 1, y: isSel ? -26 : playable ? -8 : 6, rotate: (i - mid) * Math.min(3, 18 / Math.max(hand.length, 1)) }}
                    exit={{ opacity: 0 }}
                    whileTap={{ scale: 0.96 }}
                    transition={{ type: 'spring', stiffness: 380, damping: 30, delay: delay(key(c)) }}
                    className={cx('absolute top-4 rounded-[7px]', !playable && myTurnToAct && 'brightness-75', playable && myTurnToAct && 'ca-playable')}
                    style={{ left: i * step, zIndex: i, transformOrigin: '50% 120%' }}
                    aria-label={`${uiRank(c)} ${SUIT_NAME[c.suit]}${playable ? tr(', можно сыграть') : ''}`}
                  >
                    <PlayingCard suit={c.suit} rank={uiRank(c)} width={HAND_W} fourColor={fourColor} className={cx(isSel && 'outline-3 outline-solid outline-accent')} />
                  </motion.button>
                );
              })}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </LayoutGroup>
  );
}
