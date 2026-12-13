import type { GameType } from '@card-arena/shared-types';
import type { g108, kozel, thousand } from '@card-arena/game-engines';
import { cx } from '../components/ui';
import { tr } from '../i18n';

/** A score sheet: one row per game/round/deal, one column per side, and the totals underneath. */
export interface Sheet {
  title: string;
  columns: string[];
  /** Column of the viewer (highlighted). */
  mine: number | null;
  rowLabel: string;
  rows: string[][];
  totals: { label: string; cells: string[] }[];
}

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

export function kozelSheet(view: kozel.KozelView, me: number, names: string[]): Sheet | null {
  const log = view.log ?? [];
  if (!log.length) return null;
  const myTeam = me % 2;
  const duel = view.players === 2;
  const cols = [myTeam, 1 - myTeam] as (0 | 1)[];
  return {
    title: tr('Итоги партии'),
    columns: duel ? [tr('Вы'), names[(me + 1) % 2] ?? tr('Соперник')] : [tr('Мы'), tr('Они')],
    mine: 0,
    rowLabel: tr('Игра'),
    rows: log.map((g) => cols.map((t) => (g.penalty[t] ? `${g.points[t]} · −${g.penalty[t]}` : String(g.points[t])))),
    totals: [
      { label: tr('Очки'), cells: cols.map((t) => String(log.reduce((k, g) => k + g.points[t], 0))) },
      { label: tr('Штраф'), cells: cols.map((t) => (view.penalties[t] ? `−${view.penalties[t]}` : '0')) },
    ],
  };
}

export function g108Sheet(view: g108.G108View, me: number, names: string[]): Sheet | null {
  const log = view.log ?? [];
  if (!log.length) return null;
  return {
    title: tr('Таблица очков'),
    columns: names,
    mine: me,
    rowLabel: tr('Кон'),
    rows: log.map((r) => r.added.map((a, i) => (view.players[i]!.out && r === log.at(-1) && a === 0 ? '—' : signed(a)))),
    totals: [{ label: tr('Итого'), cells: view.players.map((p) => (p.out ? `${p.score} ✕` : String(p.score))) }],
  };
}

export function thousandSheet(view: thousand.ThousandView, me: number, names: string[]): Sheet | null {
  const log = view.log ?? [];
  if (!log.length) return null;
  return {
    title: tr('Таблица очков'),
    columns: names,
    mine: me,
    rowLabel: tr('Раздача'),
    rows: log.map((d) => d.delta.map(signed)),
    totals: [{ label: tr('Итого'), cells: view.players.map((p) => String(p.score)) }],
  };
}

/** Sheet for an online room's latest frame (null for Durak, which has no points). */
export function sheetFor(game: GameType, view: unknown, me: number, names: string[]): Sheet | null {
  if (!view) return null;
  if (game === 'kozel') return kozelSheet(view as kozel.KozelView, me, names);
  if (game === 'game108') return g108Sheet(view as g108.G108View, me, names);
  if (game === 'thousand') return thousandSheet(view as thousand.ThousandView, me, names);
  return null;
}

export function ScoreSheet({ sheet, className }: { sheet: Sheet; className?: string }) {
  const n = sheet.columns.length;
  const grid = { gridTemplateColumns: `3.6rem repeat(${n}, minmax(0, 1fr))` };
  return (
    <div className={cx('mt-4 text-left', className)}>
      <p className="mb-1.5 text-[11px] font-bold tracking-wider text-muted uppercase">{sheet.title}</p>
      <div className="overflow-hidden rounded-2xl bg-surface text-xs tabular-nums ring-1 ring-line">
        <div className="grid items-center gap-1 border-b border-line px-2 py-1.5 font-bold" style={grid}>
          <span className="text-muted">#</span>
          {sheet.columns.map((c, i) => (
            <span key={i} className={cx('truncate text-center', i === sheet.mine ? 'text-accent' : 'text-ink')}>{c}</span>
          ))}
        </div>
        <div className="max-h-44 overflow-y-auto">
          {sheet.rows.map((row, r) => (
            <div key={r} className={cx('grid items-center gap-1 px-2 py-1', r % 2 ? 'bg-white/[.03]' : '')} style={grid}>
              <span className="text-muted">{r + 1}</span>
              {row.map((c, i) => (
                <span key={i} className={cx('text-center', c.includes('−') ? 'text-danger' : i === sheet.mine ? 'text-ink' : 'text-muted')}>{c}</span>
              ))}
            </div>
          ))}
        </div>
        {sheet.totals.map((t) => (
          <div key={t.label} className="grid items-center gap-1 border-t border-line bg-accent/10 px-2 py-1.5 font-extrabold" style={grid}>
            <span className="truncate text-[10px] text-muted uppercase">{t.label}</span>
            {t.cells.map((c, i) => (
              <span key={i} className={cx('text-center', i === sheet.mine ? 'text-accent' : 'text-ink')}>{c}</span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
