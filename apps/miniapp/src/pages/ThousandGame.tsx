import { thousand, type Card } from '@card-arena/game-engines';
import { PlayingCard, RANK_LABEL_RU } from '@card-arena/ui';
import { ArrowRight, Check, Minus, Plus, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Button, cx, Glass } from '../components/ui';
import { key, same, SUIT_NAME, SUIT_SYMBOL, uiRank } from '../game/cards';
import { Hand, NextHint, ResultModal, SeatBadge, seatPositions, StatusLine, TableHeader, TrickArea } from '../game/parts';
import { ScoreSheet, thousandSheet } from '../game/ScoreSheet';
import { BOT_NAMES, ME, useLocalGame, type LocalGameSpec, type TableProps } from '../game/useLocalGame';
import { haptic } from '../lib/telegram';
import { sfx } from '../lib/sound';
import { useMe } from '../state/session';
import { tr } from '../i18n';

const SUITS = ['spades', 'clubs', 'diamonds', 'hearts'] as const;

function sort1000(hand: Card[], trump: Card['suit'] | null): Card[] {
  const order = trump ? [...SUITS.filter((s) => s !== trump), trump] : [...SUITS];
  return hand.slice().sort((a, b) => order.indexOf(a.suit) - order.indexOf(b.suit) || thousand.order(a) - thousand.order(b));
}

export function errorText(e: unknown): string {
  if (!(e instanceof thousand.ThousandError)) return tr('Так нельзя');
  switch (e.code) {
    case 'must_follow': return tr('Нужно ходить в масть');
    case 'must_trump': return tr('Нет масти — нужно бить козырем');
    case 'bid_too_high': return tr('Без марьяжа нельзя заказывать больше 120');
    case 'bid_too_low': return tr('Заказ должен быть выше текущего');
    case 'bad_cards': return tr('Выберите нужное количество карт');
    case 'not_your_turn': return tr('Сейчас не ваш ход');
    default: return tr('Так нельзя');
  }
}

export function ThousandGamePage() {
  const [params] = useSearchParams();
  const n = Math.min(3, Math.max(1, Number(params.get('n')) || 2));
  const level: thousand.ThousandBotLevel = params.get('level') === 'easy' ? 'easy' : 'normal';
  const rules: Partial<thousand.ThousandRules> = {
    bidStep: params.get('step') === '10' ? 10 : 5,
    barrel: params.get('barrel') !== '0',
    bolts: params.get('bolts') !== '0',
    dump555: params.get('dump') === '1',
  };
  const names = [tr('Вы'), ...BOT_NAMES.slice(0, n)];

  const spec = useMemo<LocalGameSpec<thousand.ThousandState, thousand.ThousandAction, thousand.ThousandView>>(
    () => ({
      create: (seed) => thousand.newGame({ players: n + 1, seed, rules }),
      apply: thousand.applyAction,
      actor: (s) => (s.phase === 'bidding' || s.phase === 'prikup' || s.phase === 'playing' ? s.turn : null),
      bot: (s, seat, rng) => thousand.chooseBotAction(s, seat, level, rng),
      view: thousand.viewFor,
      botDelay: (s) => (s.phase === 'prikup' ? 2200 : s.phase === 'bidding' ? 700 : 800),
      pauseAfter: (prev, next) => (next.lastTrick !== prev.lastTrick ? 1300 : 0),
      next: (s) => (s.phase === 'dealOver' ? { type: 'nextDeal', player: ME } : null),
      errorText,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const game = useLocalGame(spec);
  return <ThousandTable game={game} me={ME} names={names} exitTo="/bot/1000" />;
}

export function ThousandTable({ game, me: ME, names, exitTo, online }: TableProps<thousand.ThousandView, thousand.ThousandAction>) {
  const me = useMe();
  const navigate = useNavigate();
  const fourColor = me.settings.fourColorSuits;
  const { view, hold, thinking } = game;
  const allSeats = names.map((_, i) => i);
  const pos = seatPositions(allSeats, ME);
  const myTurn = view.turn === ME && !hold && (view.phase === 'bidding' || view.phase === 'prikup' || view.phase === 'playing');
  const hand = sort1000(view.hand, view.trump);
  const finished = view.phase === 'finished';
  const won = finished && view.winner === ME;
  const opponents = view.active.filter((s) => s !== view.declarer);
  const need = view.active.length === 2 ? view.prikupShown.length : view.active.length - 1;

  const [picked, setPicked] = useState<Card[]>([]);
  const [finalBid, setFinalBid] = useState(100);
  const [myBid, setMyBid] = useState(105);
  useEffect(() => {
    setPicked([]);
    setFinalBid(view.bid);
  }, [view.phase, view.dealNo, view.bid]);
  useEffect(() => setMyBid(view.bid + view.rules.bidStep), [view.bid, view.rules.bidStep, view.dealNo]);
  useEffect(() => {
    if (!finished) return;
    if (won) {
      haptic.notify('success');
      sfx.success();
    } else haptic.notify('error');
  }, [finished, won]);

  const remaining = view.hand.filter((c) => !picked.some((p) => same(p, c)));
  const raiseMax = Math.max(view.bid, thousand.maxBid(view.rules, remaining));

  const onTap = (c: Card) => {
    if (view.phase === 'prikup' && myTurn) {
      haptic.tap();
      setPicked((p) => (p.some((x) => same(x, c)) ? p.filter((x) => !same(x, c)) : p.length < need ? [...p, c] : p));
      return;
    }
    if (view.phase === 'playing' && myTurn) {
      game.act({ type: 'play', card: c });
      return;
    }
    haptic.notify('warning');
  };

  const showTrick = view.trick.length ? view.trick : hold && view.lastTrick ? view.lastTrick : [];
  const lastMarriage = view.marriages[view.marriages.length - 1];
  const marriageShown =
    lastMarriage && showTrick.some((t) => t.seat === lastMarriage.seat && t.card.suit === lastMarriage.suit && (t.card.rank === 12 || t.card.rank === 13) && t === showTrick[0]);

  const bubble = (s: number): string | null => {
    if (view.phase === 'bidding') {
      const b = view.bids[s];
      return b === undefined ? null : b === 'pass' ? tr('Пас') : String(b);
    }
    if (marriageShown && lastMarriage!.seat === s) return tr('Марьяж {0} +{1}', { 0: SUIT_SYMBOL[lastMarriage!.suit], 1: thousand.MARRIAGE[lastMarriage!.suit] });
    return null;
  };

  const status = (() => {
    if (view.phase === 'bidding') {
      return myTurn ? tr('Торг: текущий заказ {0} ({1}). Ваше слово', { 0: view.bid, 1: names[view.bidder] }) : thinking !== null ? tr('{0} торгуется…', { 0: names[thinking] }) : '';
    }
    if (view.phase === 'prikup') {
      if (!myTurn) return tr('{0} забирает прикуп (заказ {1})', { 0: names[view.declarer], 1: view.bid });
      return view.active.length === 2 ? tr('Выберите {0} карты в снос', { 0: need }) : tr('Отдайте по карте соперникам: выбрано {0} из {1}', { 0: picked.length, 1: need });
    }
    if (view.phase === 'playing') {
      if (myTurn) return view.trick.length ? tr('Ваш ход') : tr('Ваш ход — выберите карту');
      if (hold && view.lastTrickWinner !== null) return tr('Взятку берёт {0}', { 0: view.lastTrickWinner === ME ? tr('вы') : names[view.lastTrickWinner] });
      return thinking !== null ? tr('{0} думает…', { 0: names[thinking] }) : '';
    }
    return '';
  })();

  const seatBadge = (s: number) => (
    <SeatBadge
      key={s}
      name={names[s]!}
      cards={view.active.includes(s) ? view.players[s]!.cards : undefined}
      active={view.turn === s && !finished && view.phase !== 'dealOver'}
      sub={<span className={view.players[s]!.score >= 880 ? 'text-accent' : 'text-muted'}>{view.players[s]!.score}</span>}
      tag={!view.active.includes(s) ? tr('сдаёт') : view.phase !== 'bidding' && view.declarer === s ? tr('заказ {0}', { 0: view.bid }) : null}
      tagTone={!view.active.includes(s) ? 'muted' : 'accent'}
      bubble={bubble(s)}
    />
  );
  const byPos = (p: string) => allSeats.filter((s) => s !== ME && pos[s] === p).map(seatBadge);

  return (
    <div className="relative mx-auto flex h-dvh max-w-lg flex-col overflow-hidden px-3">
      <TableHeader
        title={tr('Тысяча · {0}', { 0: view.trump ? tr('козырь {0}', { 0: SUIT_SYMBOL[view.trump] }) : tr('без козыря') })}
        exitTo={exitTo}
        right={<span className="rounded-full bg-surface px-2 py-0.5 text-ink tabular-nums">{tr('Вы:')} {view.players[ME]!.score}</span>}
      />
      <div className="mt-2 flex justify-around">
        {byPos('top-left')}
        {byPos('top')}
        {byPos('top-right')}
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-between">
        <div className="w-[76px]">{byPos('left')}</div>
        <div className="flex flex-col items-center">
          {view.phase === 'bidding' && (
            <div className="flex flex-col items-center gap-1">
              <div className="flex">
                {Array.from({ length: view.prikupCount }).map((_, i) => (
                  <PlayingCard key={i} faceDown skin={me.settings.cardSkin} width={52} style={{ marginLeft: i ? -22 : 0 }} />
                ))}
              </div>
              <span className="text-[11px] font-bold text-muted">{tr('прикуп')}</span>
            </div>
          )}
          {view.phase === 'prikup' && (
            <div className="flex flex-col items-center gap-1">
              <div className="flex gap-1">
                {view.prikupShown.map((c) => (
                  <PlayingCard key={key(c)} suit={c.suit} rank={uiRank(c)} width={56} fourColor={fourColor} />
                ))}
              </div>
              <span className="text-[11px] font-bold text-muted">{tr('прикуп →')} {names[view.declarer]}</span>
            </div>
          )}
          {(view.phase === 'playing' || view.phase === 'dealOver' || finished) && (
            <TrickArea trick={showTrick} pos={pos} fourColor={fourColor} winner={hold ? view.lastTrickWinner : null} />
          )}
        </div>
        <div className="w-[76px]">{byPos('right')}</div>
      </div>

      {view.phase === 'playing' && (
        <p className="text-center text-[11px] font-bold text-muted tabular-nums">
          {names[view.declarer]}: {view.taken[view.declarer]} {tr('из')} {view.bid}
          {opponents.map((o) => ` · ${names[o]}: ${view.taken[o]}`).join('')}
        </p>
      )}

      <div className="mt-1 flex flex-col items-center gap-2">
        <StatusLine error={game.error} text={status} />
        {myTurn && view.phase === 'bidding' && (
          <div className="flex items-center gap-2">
            <Button variant="secondary" className="h-11" onClick={() => game.act({ type: 'pass' })}>
              {tr('Пас')}
            </Button>
            {view.bid + view.rules.bidStep <= view.maxBid ? (
              <>
                <Stepper value={myBid} min={view.bid + view.rules.bidStep} max={view.maxBid} step={view.rules.bidStep} onChange={setMyBid} />
                <Button className="h-11" onClick={() => game.act({ type: 'bid', amount: myBid })}>
                  {tr('Заказать')}
                </Button>
              </>
            ) : (
              <span className="text-xs text-muted">{tr('Выше')} {view.maxBid} {tr('без марьяжа нельзя')}</span>
            )}
          </div>
        )}
        {myTurn && view.phase === 'prikup' && (
          <Glass className="w-full p-3">
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-bold">
              {view.active.length === 2 ? (
                <span className="text-muted">{tr('В снос:')} {picked.length} / {need}</span>
              ) : (
                opponents.map((o, i) => (
                  <span key={o} className="flex items-center gap-1 rounded-full bg-surface px-2 py-1">
                    → {names[o]}: {picked[i] ? `${RANK_LABEL_RU[uiRank(picked[i]!)]}${SUIT_SYMBOL[picked[i]!.suit]}` : '—'}
                  </span>
                ))
              )}
            </div>
            <div className="mt-2 flex items-center justify-center gap-2">
              <span className="text-xs text-muted">{tr('Заказ')}</span>
              <Stepper value={finalBid} min={view.bid} max={raiseMax} step={view.rules.bidStep} onChange={setFinalBid} />
              <Button className="h-10" icon={<Check className="size-4" />} disabled={picked.length !== need} onClick={() => game.act({ type: 'distribute', cards: picked, bid: finalBid })}>
                {tr('Играть')}
              </Button>
            </div>
          </Glass>
        )}
      </div>
      <Hand
        cards={hand}
        fourColor={fourColor}
        dim={myTurn && view.phase === 'playing'}
        playable={(c) => (view.phase === 'playing' ? myTurn && view.legal.some((x) => same(x, c)) : view.phase === 'prikup' && myTurn)}
        selected={(c) => picked.some((p) => same(p, c))}
        onTap={onTap}
      />

      <ResultModal
        open={view.phase === 'dealOver' && !hold}
        icon={<ArrowRight className="size-7" />}
        title={view.lastDeal ? `${view.lastDeal.declarer === ME ? tr('Вы') : names[view.lastDeal.declarer]}: ${view.lastDeal.made ? tr('сыграно') : tr('не сыграно')} ${view.lastDeal.bid}` : ''}
        primary={{ label: online ? tr('Готов{0}', { 0: online.nextVotes.includes(ME) ? ' ✓' : '' }) : tr('Следующая раздача'), onClick: game.nextDeal, icon: <ArrowRight className="size-4" /> }}
      >
        <DealTable view={view} names={names} me={ME} />
        {online && <NextHint online={online} />}
      </ResultModal>
      <ResultModal
        open={finished && !hold && !online}
        celebrate={won}
        icon={<Trophy className="size-7" />}
        title={won ? tr('Победа — 1000!') : tr('Победил {0}', { 0: names[view.winner ?? 0] })}
        primary={{ label: tr('Ещё раз'), onClick: game.restart }}
        secondary={{ label: tr('Меню'), onClick: () => navigate(exitTo) }}
      >
        {(() => {
          const sheet = thousandSheet(view, ME, names);
          return sheet ? <ScoreSheet sheet={sheet} /> : <DealTable view={view} names={names} me={ME} />;
        })()}
      </ResultModal>
    </div>
  );
}

function Stepper({ value, min, max, step, onChange }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  const v = Math.min(max, Math.max(min, value));
  return (
    <div className="flex items-center gap-1 rounded-2xl bg-surface p-1">
      <button type="button" aria-label={tr('Меньше')} disabled={v <= min} onClick={() => onChange(v - step)} className="grid size-9 place-items-center rounded-xl disabled:opacity-30">
        <Minus className="size-4" />
      </button>
      <span className="w-10 text-center font-extrabold tabular-nums">{v}</span>
      <button type="button" aria-label={tr('Больше')} disabled={v >= max} onClick={() => onChange(v + step)} className="grid size-9 place-items-center rounded-xl disabled:opacity-30">
        <Plus className="size-4" />
      </button>
    </div>
  );
}

function noteText(note: string, names: string[]): string | null {
  const [kind, seat] = note.split(':');
  const who = names[Number(seat)];
  switch (kind) {
    case 'bolt': return tr('{0}: болт', { 0: who });
    case 'bolt3': return tr('{0}: третий болт, −120', { 0: who });
    case 'barrel': return tr('{0} на бочке (880)', { 0: who });
    case 'barrelFall': return tr('{0} падает с бочки, −120', { 0: who });
    case 'dump': return tr('{0}: самосвал 555 → 0', { 0: who });
    default: return null;
  }
}

function DealTable({ view, names, me: ME }: { view: thousand.ThousandView; names: string[]; me: number }) {
  const d = view.lastDeal;
  if (!d) return null;
  return (
    <div className="mt-4 space-y-1 text-sm">
      {view.players.map((p, i) => (
        <div key={i} className={cx('grid grid-cols-[1fr_auto_auto] gap-3 rounded-xl bg-surface px-3 py-1.5 text-left tabular-nums', i === ME && 'font-bold')}>
          <span>
            {names[i]}
            {i === d.declarer ? tr(' · заказ') : ''}
          </span>
          <span className={cx(d.delta[i]! < 0 ? 'text-danger' : 'text-muted')}>{d.delta[i]! > 0 ? `+${d.delta[i]}` : d.delta[i]}</span>
          <span className="w-12 text-right">{p.score}</span>
        </div>
      ))}
      {d.notes.map((x) => noteText(x, names)).filter(Boolean).map((t) => (
        <p key={t} className="text-xs text-muted">{t}</p>
      ))}
    </div>
  );
}
