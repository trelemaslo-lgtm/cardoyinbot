import { kozel, type Card } from '@card-arena/game-engines';
import { PlayingCard } from '@card-arena/ui';
import { ArrowRight, Trophy } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { cx } from '../components/ui';
import { same, SUIT_NAME, SUIT_SYMBOL, uiRank } from '../game/cards';
import { Hand, ResultModal, SeatBadge, seatPositions, StatusLine, TableHeader, TrickArea } from '../game/parts';
import { BOT_NAMES, ME, useLocalGame, type LocalGameSpec } from '../game/useLocalGame';
import { haptic } from '../lib/telegram';
import { sfx } from '../lib/sound';
import { useMe } from '../state/session';

const NAMES = ['Вы', BOT_NAMES[0]!, BOT_NAMES[1]!, BOT_NAMES[2]!];
const SUIT_ORDER = ['spades', 'hearts', 'clubs', 'diamonds'] as const;

function sortKozel(hand: Card[], trump: Card['suit']): Card[] {
  const group = (c: Card) => (kozel.isTrump(c, trump) ? 9 : SUIT_ORDER.indexOf(c.suit));
  return hand.slice().sort((a, b) => group(a) - group(b) || kozel.power(a, trump) - kozel.power(b, trump));
}

function errorText(e: unknown): string {
  if (!(e instanceof kozel.KozelError)) return 'Так нельзя';
  switch (e.code) {
    case 'must_follow': return 'Нужно ходить в масть (вальты — козыри)';
    case 'must_trump': return 'Нет масти — нужно бить козырем';
    case 'not_your_turn': return 'Сейчас не ваш ход';
    default: return 'Так нельзя';
  }
}

export function KozelGamePage() {
  const me = useMe();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const fourColor = me.settings.fourColorSuits;
  const level: kozel.KozelBotLevel = params.get('level') === 'easy' ? 'easy' : 'normal';
  const rules: Partial<kozel.KozelRules> = { trumpMode: params.get('trump') === 'dealt' ? 'dealt' : 'clubs', mustTrump: params.get('mustTrump') === '1' };

  const spec = useMemo<LocalGameSpec<kozel.KozelState, kozel.KozelAction, kozel.KozelView>>(
    () => ({
      create: (seed) => kozel.newGame({ seed, rules }),
      apply: kozel.applyAction,
      actor: (s) => (s.phase === 'playing' ? s.turn : null),
      bot: (s, seat, rng) => kozel.chooseBotAction(s, seat, level, rng),
      view: kozel.viewFor,
      botDelay: (s) => (s.trick.length === 3 ? 650 : 800),
      pauseAfter: (prev, next) => (next.lastTrick !== prev.lastTrick ? 1300 : 0),
      next: (s) => (s.phase === 'dealOver' ? { type: 'nextDeal', player: ME } : null),
      errorText,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const game = useLocalGame(spec);
  const { view, hold, thinking } = game;
  const pos = seatPositions([0, 1, 2, 3]);
  const hand = sortKozel(view.hand, view.trump);
  const myTurn = view.phase === 'playing' && view.turn === ME && !hold;
  const showTrick = view.trick.length ? view.trick : hold && view.lastTrick ? view.lastTrick : [];
  const finished = view.phase === 'finished';
  const won = finished && view.loser === 1;
  const dealOver = view.phase === 'dealOver' && !hold;

  useEffect(() => {
    if (finished) {
      if (won) {
        haptic.notify('success');
        sfx.success();
      } else haptic.notify('error');
    }
  }, [finished, won]);

  const status = myTurn
    ? view.trick.length === 0 ? 'Ваш ход — выберите карту' : 'Ваш ход'
    : thinking !== null ? `${NAMES[thinking]} думает…` : hold && view.lastTrickWinner !== null ? `Взятку берёт ${view.lastTrickWinner === ME ? 'вы' : NAMES[view.lastTrickWinner]}` : '';

  const seat = (s: number) => (
    <SeatBadge
      name={NAMES[s]!}
      cards={view.counts[s]}
      active={view.turn === s && view.phase === 'playing'}
      highlight={s === 2 ? 'partner' : null}
      tag={s === 2 ? 'партнёр' : 'соперник'}
      tagTone={s === 2 ? 'accent' : 'muted'}
    />
  );

  return (
    <div className="relative mx-auto flex h-dvh max-w-lg flex-col overflow-hidden px-3">
      <TableHeader
        title={`Козёл · козырь ${SUIT_SYMBOL[view.trump]} ${SUIT_NAME[view.trump]}`}
        exitTo="/bot/kozel"
        right={
          <span className="rounded-full bg-surface px-2 py-0.5 text-ink tabular-nums" title="Штрафные очки (до 12)">
            Мы {view.penalties[0]} : {view.penalties[1]} Они
          </span>
        }
      />
      <div className="mt-2 flex justify-center">{seat(2)}</div>
      <div className="flex min-h-0 flex-1 items-center justify-between">
        {seat(1)}
        <TrickArea trick={showTrick} pos={pos} fourColor={fourColor} winner={hold ? view.lastTrickWinner : null} />
        {seat(3)}
      </div>
      <div className="flex items-center justify-center gap-3 text-[11px] font-bold text-muted tabular-nums">
        {view.trumpCard && (
          <span className="flex items-center gap-1">
            <PlayingCard suit={view.trumpCard.suit} rank={uiRank(view.trumpCard)} width={22} /> козырь
          </span>
        )}
        <span>Очки в раздаче: мы {view.points[0]} · они {view.points[1]}</span>
        {view.eggsCarry > 0 && <span className="text-accent">яйца +{view.eggsCarry}</span>}
      </div>
      <div className="mt-1">
        <StatusLine error={game.error} text={status} />
      </div>
      <Hand
        cards={hand}
        fourColor={fourColor}
        dim={myTurn}
        playable={(c) => myTurn && view.legal.some((x) => same(x, c))}
        onTap={(c) => (myTurn ? game.act({ type: 'play', card: c }) : haptic.notify('warning'))}
      />

      <ResultModal
        open={dealOver}
        icon={<ArrowRight className="size-7" />}
        title={view.lastDeal?.eggs ? 'Яйца — 60 : 60' : (view.lastDeal?.points[0] ?? 0) > 60 ? 'Раздача ваша!' : 'Раздача за соперниками'}
        subtitle={`Очки: мы ${view.lastDeal?.points[0]} · они ${view.lastDeal?.points[1]}`}
        primary={{ label: 'Следующая раздача', onClick: game.nextDeal, icon: <ArrowRight className="size-4" /> }}
      >
        <DealTable view={view} />
      </ResultModal>
      <ResultModal
        open={finished && !hold}
        icon={<Trophy className="size-7" />}
        title={won ? 'Победа! Соперники — козлы 🐐' : 'Вы — козлы 🐐'}
        subtitle={`Итог по штрафным очкам: мы ${view.penalties[0]} · они ${view.penalties[1]}`}
        primary={{ label: 'Ещё раз', onClick: game.restart }}
        secondary={{ label: 'Меню', onClick: () => navigate('/bot/kozel') }}
      >
        <DealTable view={view} />
      </ResultModal>
    </div>
  );
}

function DealTable({ view }: { view: kozel.KozelView }) {
  const d = view.lastDeal;
  if (!d) return null;
  const row = (label: string, a: number | string, b: number | string, strong?: boolean) => (
    <div className={cx('grid grid-cols-3 rounded-xl bg-surface px-3 py-1.5 text-sm tabular-nums', strong && 'font-bold')}>
      <span className="text-left text-muted">{label}</span>
      <span>{a}</span>
      <span>{b}</span>
    </div>
  );
  return (
    <div className="mt-4 space-y-1">
      <div className="grid grid-cols-3 px-3 text-xs font-bold text-muted">
        <span />
        <span>Мы</span>
        <span>Они</span>
      </div>
      {row('Очки', d.points[0], d.points[1])}
      {row('Взятки', d.tricks[0], d.tricks[1])}
      {row('Штраф', d.penalty[0] ? `+${d.penalty[0]}` : '—', d.penalty[1] ? `+${d.penalty[1]}` : '—')}
      {row('Всего', `${view.penalties[0]} / 12`, `${view.penalties[1]} / 12`, true)}
    </div>
  );
}
