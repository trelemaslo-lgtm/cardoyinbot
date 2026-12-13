import { kozel, type Card } from '@card-arena/game-engines';
import { PlayingCard } from '@card-arena/ui';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Shield, Swords, Trophy, Zap } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Button, cx } from '../components/ui';
import { key, same, SUIT_NAME, SUIT_SYMBOL, uiRank } from '../game/cards';
import { Hand, NextHint, ResultModal, SeatBadge, seatPositions, StatusLine, TableHeader, type SeatPos } from '../game/parts';
import { kozelSheet, ScoreSheet } from '../game/ScoreSheet';
import { BOT_NAMES, ME, useLocalGame, type LocalGameSpec, type TableProps } from '../game/useLocalGame';
import { haptic } from '../lib/telegram';
import { sfx } from '../lib/sound';
import { useMe } from '../state/session';
import { tr } from '../i18n';

const pen = (n: number | undefined) => (n ? `−${n}` : '0');
const NAMES = [tr('Вы'), BOT_NAMES[0]!, BOT_NAMES[1]!, BOT_NAMES[2]!];
const SUIT_ORDER = ['spades', 'hearts', 'clubs', 'diamonds'] as const;

function sortHand(hand: Card[], trump: Card['suit']): Card[] {
  const group = (c: Card) => (c.suit === trump ? 9 : SUIT_ORDER.indexOf(c.suit));
  return hand.slice().sort((a, b) => group(a) - group(b) || kozel.order(a) - kozel.order(b));
}

export function errorText(e: unknown): string {
  if (!(e instanceof kozel.KozelError)) return tr('Так нельзя');
  switch (e.code) {
    case 'mixed_suits': return tr('Ходить несколькими картами можно только одной масти');
    case 'wrong_count': return tr('Нужно положить столько же карт, сколько в ходе');
    case 'does_not_beat': return tr('Эти карты не бьют карты на столе');
    case 'no_priority': return tr('Право хода вне очереди у игрока, который ходит раньше');
    case 'not_four_of_suit': return tr('Вне очереди можно ходить только четырьмя картами одной масти');
    case 'not_your_turn': return tr('Сейчас не ваш ход');
    default: return tr('Так нельзя');
  }
}

/** Who acts next: an out-of-turn four-of-a-suit bot claims first; otherwise the leader / the player to answer. */
function actor(s: kozel.KozelState): number | null {
  if (s.phase !== 'playing') return null;
  if (s.plays.length) return s.turn;
  const claimant = kozel.outOfTurnClaimant(s);
  return claimant !== null && claimant !== ME ? claimant : s.leader;
}

const OFFSET: Record<SeatPos, string> = {
  bottom: 'col-start-2 row-start-3',
  left: 'col-start-1 row-start-2',
  top: 'col-start-2 row-start-1',
  right: 'col-start-3 row-start-2',
  'top-left': 'col-start-1 row-start-1',
  'top-right': 'col-start-3 row-start-1',
};

const FROM: Record<SeatPos, { x: number; y: number }> = {
  bottom: { x: 0, y: 160 }, top: { x: 0, y: -140 }, left: { x: -140, y: 0 }, right: { x: 140, y: 0 },
  'top-left': { x: -110, y: -110 }, 'top-right': { x: 110, y: -110 },
};

function PlaySet({ play, win, fourColor, from }: { play: kozel.KozelView['plays'][number]; win: boolean; fourColor: boolean; from: SeatPos }) {
  const w = 50;
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.7, ...FROM[from] }}
      animate={{ opacity: 1, scale: win ? 1.06 : 1, x: 0, y: 0 }}
      transition={{ type: 'spring', stiffness: 320, damping: 26 }}
      exit={{ opacity: 0, scale: 0.6, transition: { duration: 0.3 } }}
      className="flex flex-col items-center gap-0.5"
    >
      <div className={cx('flex rounded-[8px] p-0.5', win && 'ring-2 ring-accent shadow-[0_0_14px_var(--ca-glow)]')}>
        {play.cards.map((c, i) => (
          <div key={c ? key(c) : `x${i}`} style={{ marginLeft: i ? -w * 0.56 : 0 }}>
            {c ? <PlayingCard suit={c.suit} rank={uiRank(c)} width={w} fourColor={fourColor} /> : <PlayingCard faceDown width={w} />}
          </div>
        ))}
      </div>
      <span className={cx('text-[9px] font-bold uppercase', play.kind === 'discard' ? 'text-muted' : win ? 'text-accent' : 'text-ink')}>
        {play.kind === 'lead' ? tr('ход') : play.kind === 'beat' ? tr('бьёт') : tr('сброс')}
      </span>
    </motion.div>
  );
}

export function KozelGamePage() {
  const [params] = useSearchParams();
  const level: kozel.KozelBotLevel = params.get('level') === 'easy' ? 'easy' : 'normal';
  const players = params.get('players') === '2' ? 2 : 4;

  const spec = useMemo<LocalGameSpec<kozel.KozelState, kozel.KozelAction, kozel.KozelView>>(
    () => ({
      create: (seed) => kozel.newGame({ seed, players }),
      apply: kozel.applyAction,
      actor,
      bot: (s, seat, rng) => kozel.chooseBotAction(s, seat, level, rng),
      view: kozel.viewFor,
      botDelay: (s) => {
        if (!s.plays.length) {
          const claimant = kozel.outOfTurnClaimant(s);
          if (claimant === ME) return 2600; // give the human time to claim four of a suit
          if (s.leader === ME) return 1500;
        }
        return s.plays.length === s.players - 1 ? 700 : 900;
      },
      pauseAfter: (prev, next) => (next.lastRound !== prev.lastRound ? 1500 : 0),
      next: (s) => (s.phase === 'over' && s.matchLoser === null ? { type: 'nextGame', player: ME } : null),
      errorText,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const game = useLocalGame(spec);
  return <KozelTable game={game} me={ME} names={NAMES.slice(0, players)} exitTo="/bot/kozel" />;
}


export function KozelTable({ game, me: ME, names: NAMES, exitTo, online }: TableProps<kozel.KozelView, kozel.KozelAction>) {
  const me = useMe();
  const navigate = useNavigate();
  const fourColor = me.settings.fourColorSuits;
  const { view, hold, thinking } = game;
  const n = view.players;
  const duel = n === 2;
  const pos = seatPositions(Array.from({ length: n }, (_, i) => i), ME);
  const myTeam = ME % 2;
  const [LEFT, TOP, RIGHT] = duel ? [-1, (ME + 1) % 2, -1] : [(ME + 1) % 4, (ME + 2) % 4, (ME + 3) % 4];
  const us = duel ? tr('вы') : tr('мы');
  const hand = sortHand(view.hand, view.trump);
  const [sel, setSel] = useState<Card[]>([]);
  useEffect(() => setSel([]), [view.plays.length, view.gameNo, view.leader]);

  const leading = view.phase === 'playing' && !view.plays.length && view.leader === ME && !hold;
  const answering = view.phase === 'playing' && view.plays.length > 0 && view.turn === ME && !hold;
  const myTurn = leading || answering;
  const matchOver = view.matchLoser !== null;
  // Online, the room shows the final result of the match; between games the table shows the game result.
  const over = view.phase === 'over' && !hold && !(online && matchOver);
  const won = matchOver ? view.matchLoser !== myTeam : view.result?.winner === myTeam;

  useEffect(() => {
    if (!over) return;
    if (won) {
      haptic.notify('success');
      sfx.success();
    } else haptic.notify(view.result?.winner === null ? 'warning' : 'error');
  }, [over, won, view.result]);

  const showPlays = view.plays.length ? view.plays : hold && view.lastRound ? view.lastRound.plays : [];
  const winningIdx = view.plays.length ? view.winning : hold && view.lastRound ? showPlays.findIndex((p) => p.seat === view.lastRound!.winner) : -1;
  const target = view.plays.length ? (view.plays[view.winning]!.cards as Card[]) : [];
  const canBeat = answering && sel.length === view.need && kozel.beatsSet(sel, target, view.trump);
  const canLead = leading && sel.length > 0 && sel.every((c) => c.suit === sel[0]!.suit);

  const onTap = (c: Card) => {
    if (!myTurn) return haptic.notify('warning');
    haptic.tap();
    setSel((cur) => {
      if (cur.some((x) => same(x, c))) return cur.filter((x) => !same(x, c));
      if (leading) return cur.length && cur[0]!.suit !== c.suit ? [c] : [...cur, c];
      return cur.length < view.need ? [...cur, c] : [...cur.slice(1), c];
    });
  };

  const status = (() => {
    if (view.phase !== 'playing') return '';
    if (hold && view.lastRound) return tr('Карты забирает {0}', { 0: view.lastRound.winner === ME ? tr('вы') : NAMES[view.lastRound.winner] });
    if (leading) return view.canClaimFour ? tr('Ваш ход') : tr('Ваш ход: выберите карту или несколько карт одной масти');
    if (answering) return tr('Побейте {0} или сбросьте столько же', { 0: view.need === 1 ? tr('карту') : tr('{0} карты', { 0: view.need }) });
    if (view.canClaimFour) return tr('У вас 4 карты одной масти — можно ходить вне очереди!');
    return thinking !== null ? tr('{0} думает…', { 0: NAMES[thinking] }) : '';
  })();

  const seat = (s: number) => (
    <SeatBadge
      name={NAMES[s]!}
      cards={view.counts[s]}
      active={(view.plays.length ? view.turn : view.leader) === s && view.phase === 'playing' && !hold}
      highlight={s === TOP && !duel ? 'partner' : null}
      tag={s === TOP && !duel ? tr('партнёр') : tr('соперник')}
      tagTone={s === TOP && !duel ? 'accent' : 'muted'}
    />
  );

  return (
    <div className="relative mx-auto flex h-dvh max-w-lg flex-col overflow-hidden px-3">
      <TableHeader
        title={tr('Козёл · козырь {0} {1}', { 0: SUIT_SYMBOL[view.trump], 1: SUIT_NAME[view.trump] })}
        exitTo={exitTo}
        right={
          <span className="rounded-full bg-surface px-2 py-0.5 text-ink tabular-nums" title={tr('Штрафы: наши и соперников')}>
            {pen(view.penalties[myTeam])} : {pen(view.penalties[1 - myTeam])}
          </span>
        }
      />
      <div className="mt-1 flex justify-center">{seat(TOP)}</div>
      <div className="flex min-h-0 flex-1 items-center justify-between gap-1">
        {LEFT >= 0 ? seat(LEFT) : <div className="w-[76px]" />}
        <div className="relative grid flex-1 grid-cols-3 grid-rows-3 place-items-center gap-1">
          <AnimatePresence>
            {showPlays.map((p, i) => (
              <div key={`${view.gameNo}-${p.seat}-${p.kind}-${i}`} className={OFFSET[pos[p.seat]!]}>
                <PlaySet play={p} win={i === winningIdx} fourColor={fourColor} from={pos[p.seat] ?? 'bottom'} />
              </div>
            ))}
          </AnimatePresence>
          {/* stock with the trump cards */}
          <div className="col-start-2 row-start-2 flex flex-col items-center">
            {view.stockCount > 0 ? (
              <div className="relative h-[66px] w-[74px]">
                {view.openTrump && (
                  <div className="absolute top-[8px] left-[20px]" style={{ transform: 'rotate(90deg)' }}>
                    <PlayingCard suit={view.openTrump.suit} rank={uiRank(view.openTrump)} width={40} fourColor={fourColor} />
                  </div>
                )}
                {(view.stockCount > 2 || !view.openTrump) && (
                  <div className="absolute top-0 left-0">
                    <PlayingCard faceDown skin={me.settings.cardSkin} width={40} />
                  </div>
                )}
              </div>
            ) : null}
            <span className="text-[10px] font-bold text-muted tabular-nums">
              {view.stockCount ? tr('{0} в колоде', { 0: view.stockCount }) : tr('колода пуста')}
            </span>
          </div>
        </div>
        {RIGHT >= 0 ? seat(RIGHT) : <div className="w-[76px]" />}
      </div>

      <p className="text-center text-[11px] font-bold text-muted tabular-nums">
        {tr('Очки:')} {us} {view.points[myTeam]} · {duel ? tr('соперник') : tr('они')} {view.points[1 - myTeam]}
        {view.hiddenTrumpSuit && <span className="text-accent"> {tr('· новый козырь')} {SUIT_SYMBOL[view.hiddenTrumpSuit]}</span>}
      </p>
      <div className="mt-1 flex flex-col items-center gap-2">
        <StatusLine error={game.error} text={status} />
        <div className="flex min-h-11 flex-wrap justify-center gap-2">
          {leading && (
            <Button className="h-11" icon={<Swords className="size-4" />} disabled={!canLead} onClick={() => game.act({ type: 'lead', cards: sel })}>
              {tr('Ходить')}{sel.length > 1 ? ` (${sel.length})` : ''}
            </Button>
          )}
          {answering && (
            <>
              <Button className="h-11" icon={<Shield className="size-4" />} disabled={!canBeat} onClick={() => game.act({ type: 'beat', cards: sel })}>
                {tr('Бить')}
              </Button>
              <Button variant="secondary" className="h-11" disabled={sel.length !== view.need} onClick={() => game.act({ type: 'discard', cards: sel })}>
                {tr('Сбросить')}
              </Button>
            </>
          )}
          {view.canClaimFour && !hold && (
            <Button className="h-11" icon={<Zap className="size-4" />} onClick={() => game.act({ type: 'lead', cards: view.hand })}>
              {tr('4 масти — вне очереди')}
            </Button>
          )}
        </div>
      </div>
      <Hand
        cards={hand}
        fourColor={fourColor}
        dim={false}
        playable={() => myTurn}
        selected={(c) => sel.some((x) => same(x, c))}
        onTap={onTap}
      />

      <ResultModal
        open={over}
        celebrate={won && matchOver}
        icon={won ? <Trophy className="size-7" /> : <ArrowRight className="size-7" />}
        title={
          matchOver
            ? won ? tr('Партия выиграна!') : tr('Партия проиграна')
            : view.result?.winner === null ? tr('Ничья — 60 : 60') : won ? (duel ? tr('Вы выиграли игру!') : tr('Победа вашей команды!')) : duel ? tr('Игру выиграл соперник') : tr('Победа соперников')
        }
        subtitle={tr('Очки: {0} {1} · {2} {3}', { 0: us, 1: view.result?.points[myTeam], 2: duel ? tr('соперник') : tr('они'), 3: view.result?.points[1 - myTeam] })}
        primary={
          matchOver
            ? { label: tr('Новая партия'), onClick: game.restart, icon: <ArrowRight className="size-4" /> }
            : { label: online ? tr('Готов{0}', { 0: online.nextVotes.includes(ME) ? ' ✓' : '' }) : tr('Следующая игра'), onClick: game.nextDeal, icon: <ArrowRight className="size-4" /> }
        }
        secondary={online ? undefined : { label: tr('Меню'), onClick: () => navigate(exitTo) }}
      >
        <div className="mt-4 space-y-1 text-sm">
          {view.result && (view.result.penalty[0] > 0 || view.result.penalty[1] > 0) && (
            <div className="flex justify-between rounded-xl bg-danger/10 px-3 py-1.5 tabular-nums">
              <span className="text-muted">{tr('Штраф за игру')}</span>
              <span className="font-bold text-danger">
                {view.result.penalty[myTeam] ? `${duel ? tr('вам') : tr('нам')} −${view.result.penalty[myTeam]}` : `${duel ? tr('сопернику') : tr('им')} −${view.result.penalty[1 - myTeam]}`}
              </span>
            </div>
          )}
          <div className="flex justify-between rounded-xl bg-surface px-3 py-1.5 tabular-nums">
            <span className="text-muted">{tr('Штрафы (до −12)')}</span>
            <span className="font-bold">{duel ? tr('Вы') : tr('Мы')} {pen(view.penalties[myTeam])} : {pen(view.penalties[1 - myTeam])} {duel ? tr('Соперник') : tr('Они')}</span>
          </div>
          <div className="flex justify-between rounded-xl bg-surface px-3 py-1.5 tabular-nums">
            <span className="text-muted">{tr('Выиграно игр')}</span>
            <span className="font-bold">{view.series.wins[myTeam]} : {view.series.wins[1 - myTeam]}{view.series.draws ? tr(' · ничьих {0}', { 0: view.series.draws }) : ''}</span>
          </div>
          {view.result && !matchOver && (
            <p className="text-xs text-muted">{tr('Следующую игру начинает')} {view.result.lastTaker === ME ? tr('вы') : NAMES[view.result.lastTaker]} {tr('— забравший последние карты.')}</p>
          )}
          {online && !matchOver && <NextHint online={online} />}
        </div>
        {(() => {
          const sheet = kozelSheet(view, ME, NAMES);
          return sheet && <ScoreSheet sheet={sheet} />;
        })()}
      </ResultModal>
    </div>
  );
}
