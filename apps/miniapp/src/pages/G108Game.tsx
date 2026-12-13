import { g108, type Card, type Suit } from '@card-arena/game-engines';
import { PlayingCard } from '@card-arena/ui';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Hand as HandIcon, SkipForward, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Button, cx, Glass } from '../components/ui';
import { key, same, SUIT_NAME, SUIT_SYMBOL, uiRank } from '../game/cards';
import { Hand, NextHint, ResultModal, SeatBadge, StatusLine, TableHeader } from '../game/parts';
import { g108Sheet, ScoreSheet } from '../game/ScoreSheet';
import { BOT_NAMES, ME, useLocalGame, type LocalGameSpec, type TableProps } from '../game/useLocalGame';
import { haptic } from '../lib/telegram';
import { sfx } from '../lib/sound';
import { useMe } from '../state/session';
import { tr } from '../i18n';

const SUITS: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];

export function errorText(e: unknown): string {
  if (!(e instanceof g108.G108Error)) return tr('Так нельзя');
  switch (e.code) {
    case 'does_not_match': return tr('Нужна карта той же масти или того же достоинства (или дама)');
    case 'must_play': return tr('У вас есть подходящая карта — брать нельзя');
    case 'draw_first': return tr('Сначала возьмите карту');
    case 'already_drew': return tr('Вы уже брали карту — сыграйте её или нажмите «Пас»');
    case 'not_your_turn': return tr('Сейчас не ваш ход');
    default: return tr('Так нельзя');
  }
}

function sort108(hand: Card[]): Card[] {
  return hand.slice().sort((a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || a.rank - b.rank);
}

function eventText(e: g108.G108View['lastEvent']): string | null {
  if (!e) return null;
  if (e.kind === 'drew') return e.n ? tr('+{0} карт{1}', { 0: e.n, 1: e.n === 1 ? tr('а') : tr('ы') }) : tr('нечего брать');
  if (e.kind === 'skip') return tr('Пропуск хода');
  return tr('Заказ {0}', { 0: SUIT_SYMBOL[e.suit!] });
}

export function G108GamePage() {
  const [params] = useSearchParams();
  const n = Math.min(5, Math.max(1, Number(params.get('n')) || 2));
  const level: g108.G108BotLevel = params.get('level') === 'easy' ? 'easy' : 'normal';
  const exactReset = params.get('reset') === 'half' ? 'half' : 'zero';
  const names = [tr('Вы'), ...BOT_NAMES.slice(0, n)];

  const spec = useMemo<LocalGameSpec<g108.G108State, g108.G108Action, g108.G108View>>(
    () => ({
      create: (seed) => g108.newGame({ players: n + 1, seed, rules: { exactReset } }),
      apply: g108.applyAction,
      actor: (s) => (s.phase === 'playing' ? s.turn : null),
      bot: (s, seat, rng) => g108.chooseBotAction(s, seat, level, rng),
      view: g108.viewFor,
      botDelay: (_s, a) => (a.type === 'pass' ? 450 : a.type === 'draw' ? 600 : 850),
      pauseAfter: (prev, next) => (next.phase !== 'playing' && prev.phase === 'playing' ? 900 : 0),
      next: (s) => (s.phase === 'roundOver' ? { type: 'nextRound', player: ME } : null),
      errorText,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const game = useLocalGame(spec);
  return <G108Table game={game} me={ME} names={names} exitTo="/bot/108" />;
}

export function G108Table({ game, me: ME, names, exitTo, online }: TableProps<g108.G108View, g108.G108Action>) {
  const me = useMe();
  const navigate = useNavigate();
  const fourColor = me.settings.fourColorSuits;
  const { view, hold, thinking } = game;
  const [queen, setQueen] = useState<Card | null>(null);
  const myTurn = view.phase === 'playing' && view.turn === ME;
  const hand = sort108(view.hand);
  const finished = view.phase === 'finished';
  const won = finished && view.winner === ME;

  useEffect(() => {
    if (!finished) return;
    if (won) {
      haptic.notify('success');
      sfx.success();
    } else haptic.notify('error');
  }, [finished, won]);
  useEffect(() => {
    if (!myTurn) setQueen(null);
  }, [myTurn]);

  const onTap = (c: Card) => {
    if (!myTurn) return haptic.notify('warning');
    if (!view.legal.some((x) => same(x, c))) {
      game.act({ type: 'play', card: c }); // shows the reason
      return;
    }
    if (c.rank === 12) {
      haptic.tap();
      setQueen(c);
      return;
    }
    game.act({ type: 'play', card: c });
  };

  const status = (() => {
    if (view.phase !== 'playing') return '';
    if (myTurn) {
      if (view.mustCover) return view.legal.length ? tr('Накройте восьмёрку') : tr('Нечем накрыть восьмёрку — берите карту');
      if (view.canPass) return view.legal.length ? tr('Сыграйте взятую карту или нажмите «Пас»') : tr('Не подошло — нажмите «Пас»');
      return view.legal.length ? tr('Ваш ход') : tr('Подходящей карты нет — возьмите из колоды');
    }
    return thinking !== null ? tr('{0} ходит…', { 0: names[thinking] }) : '';
  })();

  const bubbleSeat = view.lastEvent?.seat ?? null;
  const others = names.map((_, i) => (ME + 1 + i) % names.length).slice(0, names.length - 1);

  return (
    <div className="relative mx-auto flex h-dvh max-w-lg flex-col overflow-hidden px-3">
      <TableHeader title={tr('108 · до {0} очков', { 0: view.rules.target })} exitTo={exitTo} right={<span className="rounded-full bg-surface px-2 py-0.5 text-ink tabular-nums">{tr('Вы:')} {view.players[ME]!.score}</span>} />
      <div className="mt-3 flex flex-wrap justify-center gap-x-1 gap-y-3">
        {others.map((s) => (
          <SeatBadge
            key={s}
            name={names[s]!}
            cards={view.players[s]!.out ? undefined : view.players[s]!.cards}
            active={view.turn === s && view.phase === 'playing'}
            sub={<span className={view.players[s]!.out ? 'text-danger' : 'text-muted'}>{view.players[s]!.score} {tr('очк.')}</span>}
            tag={view.players[s]!.out ? tr('выбыл') : null}
            tagTone="danger"
            bubble={bubbleSeat === s ? eventText(view.lastEvent) : null}
          />
        ))}
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center gap-8">
        <div className="flex flex-col items-center gap-1">
          <button
            type="button"
            disabled={!view.canDraw}
            onClick={() => game.act({ type: 'draw' })}
            className={cx('relative rounded-[8px] transition', view.canDraw && 'ring-2 ring-accent shadow-[0_0_18px_var(--ca-glow)]')}
            aria-label={tr('Взять карту из колоды')}
          >
            {view.stockCount > 0 ? (
              <>
                <PlayingCard faceDown skin={me.settings.cardSkin} width={70} style={{ position: 'absolute', transform: 'translate(3px,3px)' }} />
                <PlayingCard faceDown skin={me.settings.cardSkin} width={70} />
              </>
            ) : (
              <div className="grid h-[98px] w-[70px] place-items-center rounded-[8px] border border-dashed border-line text-[10px] text-muted">{tr('пусто')}</div>
            )}
          </button>
          <span className="text-[11px] font-bold text-muted tabular-nums">{view.stockCount} {tr('в колоде')}</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          <div className="relative h-[124px] w-[90px]">
            <AnimatePresence>
              <motion.div
                key={key(view.top)}
                layoutId={key(view.top)}
                className="absolute inset-0 grid place-items-center"
                initial={{ opacity: 0, scale: 0.7, y: -40 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0 }}
              >
                <PlayingCard suit={view.top.suit} rank={uiRank(view.top)} width={84} fourColor={fourColor} />
              </motion.div>
            </AnimatePresence>
          </div>
          <span className={cx('text-[11px] font-extrabold', view.suit !== view.top.suit ? 'text-accent' : 'text-muted')}>
            {view.suit !== view.top.suit ? tr('Заказ: ') : tr('Масть: ')}
            {SUIT_SYMBOL[view.suit]} {SUIT_NAME[view.suit]}
          </span>
        </div>
      </div>

      <div className="flex flex-col items-center gap-2">
        <StatusLine error={game.error} text={bubbleSeat === ME && view.lastEvent && view.lastEvent.kind !== 'suit' && !myTurn ? tr('Вам: {0}', { 0: eventText(view.lastEvent) }) : status} />
        <div className="flex min-h-11 gap-2">
          {myTurn && view.canDraw && (
            <Button className="h-11" icon={<HandIcon className="size-4" />} onClick={() => game.act({ type: 'draw' })}>
              {tr('Взять карту')}
            </Button>
          )}
          {myTurn && view.canPass && (
            <Button variant="secondary" className="h-11" icon={<SkipForward className="size-4" />} onClick={() => game.act({ type: 'pass' })}>
              {tr('Пас')}
            </Button>
          )}
        </div>
      </div>
      <Hand cards={hand} fourColor={fourColor} dim={myTurn} playable={(c) => myTurn && view.legal.some((x) => same(x, c))} onTap={onTap} />

      <AnimatePresence>
        {queen && (
          <motion.div className="fixed inset-0 z-40 grid place-items-end bg-black/40 p-4 pb-40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setQueen(null)}>
            <Glass strong className="mx-auto w-full max-w-sm p-4 text-center" initial={{ y: 30 }} animate={{ y: 0 }} onClick={(e) => e.stopPropagation()}>
              <p className="font-bold">{tr('Какую масть заказать?')}</p>
              <div className="mt-3 grid grid-cols-4 gap-2">
                {SUITS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={cx('glass h-14 rounded-2xl text-2xl font-black', s === 'hearts' || s === 'diamonds' ? 'text-red-500' : 'text-ink')}
                    onClick={() => {
                      const card = queen;
                      setQueen(null);
                      game.act({ type: 'play', card, suit: s });
                    }}
                    aria-label={SUIT_NAME[s]}
                  >
                    {SUIT_SYMBOL[s]}
                  </button>
                ))}
              </div>
            </Glass>
          </motion.div>
        )}
      </AnimatePresence>

      <ResultModal
        open={view.phase === 'roundOver' && !hold}
        icon={<ArrowRight className="size-7" />}
        title={view.lastRound?.winner === ME ? tr('Вы закончили первым!') : tr('Кон за: {0}', { 0: names[view.lastRound?.winner ?? 0] })}
        primary={{ label: online ? tr('Готов{0}', { 0: online.nextVotes.includes(ME) ? ' ✓' : '' }) : tr('Следующий кон'), onClick: game.nextDeal, icon: <ArrowRight className="size-4" /> }}
      >
        <ScoreTable view={view} names={names} me={ME} />
        {online && <NextHint online={online} />}
      </ResultModal>
      <ResultModal
        open={finished && !hold && !online}
        celebrate={won}
        icon={<Trophy className="size-7" />}
        title={won ? tr('Победа!') : tr('Победил {0}', { 0: names[view.winner ?? 0] })}
        subtitle={won ? tr('Все соперники перебрали 108') : view.players[ME]!.out ? tr('Вы перебрали 108') : undefined}
        primary={{ label: tr('Ещё раз'), onClick: game.restart }}
        secondary={{ label: tr('Меню'), onClick: () => navigate(exitTo) }}
      >
        {(() => {
          const sheet = g108Sheet(view, ME, names);
          return sheet ? <ScoreSheet sheet={sheet} /> : <ScoreTable view={view} names={names} me={ME} />;
        })()}
      </ResultModal>
    </div>
  );
}

function ScoreTable({ view, names, me: ME }: { view: g108.G108View; names: string[]; me: number }) {
  const r = view.lastRound;
  return (
    <div className="mt-4 space-y-1 text-sm">
      {view.players.map((p, i) => {
        const add = r?.added[i] ?? 0;
        return (
          <div key={i} className={cx('flex justify-between rounded-xl bg-surface px-3 py-1.5 tabular-nums', p.out && 'text-danger', i === ME && 'font-bold')}>
            <span>{names[i]}</span>
            <span className="flex gap-3">
              <span className="text-muted">{add > 0 ? `+${add}` : add < 0 ? add : '0'}</span>
              <span>{p.score}{r?.reset.includes(i) ? ' ⟲' : ''}{p.out ? tr(' · выбыл') : ''}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}
