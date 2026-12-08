import { betExposure, outcomeWeights } from './bet.js';
import { Sum, ratio } from './num.js';
import { isSettledOutcome, type BetOutcome, type CalcBet, type EvaluatedBet } from './types.js';
import { BET_OUTCOMES } from './types.js';

export interface GroupRow {
  key: string;
  label: string;
  /** Nº de apostas (inclui pendentes). */
  bets: number;
  settled: number;
  /** Participação no total de apostas (fração 0–1). */
  share: number | null;
  staked: number;
  profit: number;
  roi: number | null;
  hitRate: number | null;
  averageOdds: number | null;
}

class Acc {
  bets = 0;
  settled = 0;
  wins = 0;
  losses = 0;
  staked = new Sum();
  profit = new Sum();
  odds = new Sum();
  add(e: EvaluatedBet): void {
    this.bets++;
    if (!isSettledOutcome(e.outcome)) return;
    this.settled++;
    this.staked.add(betExposure(e.bet));
    this.profit.add(e.profit);
    this.odds.add(e.bet.odds);
    const w = outcomeWeights(e.outcome);
    this.wins += w.win;
    this.losses += w.loss;
  }
  row(key: string, label: string, total: number): GroupRow {
    return {
      key,
      label,
      bets: this.bets,
      settled: this.settled,
      share: ratio(this.bets, total),
      staked: this.staked.value,
      profit: this.profit.value,
      roi: ratio(this.profit.value, this.staked.value),
      hitRate: ratio(this.wins, this.wins + this.losses),
      averageOdds: ratio(this.odds.value, this.settled),
    };
  }
}

export interface GroupKey {
  key: string;
  label?: string;
}

/**
 * Agrupa apostas por uma dimensão. `keyOf` devolve a chave (e rótulo) do grupo,
 * ou null para excluir a aposta. `seed` garante linhas mesmo sem apostas (ex.: faixas fixas).
 */
export function groupBets<B extends CalcBet>(
  bets: readonly EvaluatedBet<B>[],
  keyOf: (e: EvaluatedBet<B>) => GroupKey | string | null,
  seed: readonly GroupKey[] = [],
): GroupRow[] {
  const accs = new Map<string, { acc: Acc; label: string }>();
  for (const s of seed) accs.set(s.key, { acc: new Acc(), label: s.label ?? s.key });
  let total = 0;
  for (const e of bets) {
    const k = keyOf(e);
    if (k === null) continue;
    const key = typeof k === 'string' ? k : k.key;
    let entry = accs.get(key);
    if (!entry) {
      entry = { acc: new Acc(), label: typeof k === 'string' ? k : (k.label ?? k.key) };
      accs.set(key, entry);
    }
    entry.acc.add(e);
    total++;
  }
  return [...accs.entries()].map(([key, { acc, label }]) => acc.row(key, label, total));
}

/** Tabela por status/resultado. A soma das contagens é sempre o total de apostas. */
export function byOutcome<B extends CalcBet>(bets: readonly EvaluatedBet<B>[]): GroupRow[] {
  const rows = groupBets(
    bets,
    (e) => e.outcome,
    BET_OUTCOMES.map((o) => ({ key: o })),
  );
  const optional: BetOutcome[] = ['half_win', 'half_loss', 'cashout_even'];
  return rows.filter((r) => r.bets > 0 || !optional.includes(r.key as BetOutcome));
}

export function byFormat<B extends CalcBet>(bets: readonly EvaluatedBet<B>[]): GroupRow[] {
  return groupBets(bets, (e) => e.bet.type).sort((a, b) => b.bets - a.bets);
}

export interface Range {
  key: string;
  label: string;
  min: number;
  /** Limite superior exclusivo; Infinity para a última faixa aberta. */
  max: number;
}

/** Faixas de odd fixas do Analyzer. */
export const ODDS_RANGES: readonly Range[] = [
  [1, 1.2],
  [1.2, 1.4],
  [1.4, 1.6],
  [1.6, 1.8],
  [1.8, 2],
  [2, 2.5],
  [2.5, 3],
  [3, 4],
  [4, 5],
  [5, 9],
  [9, Infinity],
].map(([min, max]) => ({
  key: `${min!.toFixed(2)}-${max === Infinity ? 'max' : max!.toFixed(2)}`,
  label: max === Infinity ? `${min!.toFixed(2)}+` : `${min!.toFixed(2)} – ${max!.toFixed(2)}`,
  min: min!,
  max: max!,
}));

function inRange(value: number, ranges: readonly Range[], lastInclusive = false): Range | null {
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i]!;
    const isLast = i === ranges.length - 1;
    if (value >= r.min && (value < r.max || (isLast && lastInclusive && value <= r.max))) return r;
  }
  return null;
}

export function byOddsRange<B extends CalcBet>(bets: readonly EvaluatedBet<B>[]): GroupRow[] {
  return groupBets(bets, (e) => inRange(e.bet.odds, ODDS_RANGES), ODDS_RANGES).filter(
    (r) => r.bets > 0,
  );
}

/** 5 faixas iguais entre o menor e o maior stake. */
export function stakeRanges(stakes: readonly number[], count = 5): Range[] {
  if (stakes.length === 0) return [];
  let min = Infinity;
  let max = -Infinity;
  for (const s of stakes) {
    if (s < min) min = s;
    if (s > max) max = s;
  }
  if (min === max) {
    return [{ key: '0', label: `${min.toFixed(2)}`, min, max }];
  }
  const width = (max - min) / count;
  return Array.from({ length: count }, (_, i) => {
    const lo = min + width * i;
    const hi = i === count - 1 ? max : min + width * (i + 1);
    return { key: String(i), label: `${lo.toFixed(2)} – ${hi.toFixed(2)}`, min: lo, max: hi };
  });
}

export function byStakeRange<B extends CalcBet>(bets: readonly EvaluatedBet<B>[]): GroupRow[] {
  const ranges = stakeRanges(bets.map((e) => e.bet.stake));
  return groupBets(bets, (e) => inRange(e.bet.stake, ranges, true), ranges);
}

/** Faixas de EV de 10 em 10 pontos percentuais. Só apostas com probabilidade informada. */
export function byEvRange<B extends CalcBet>(bets: readonly EvaluatedBet<B>[]): GroupRow[] {
  const rows = groupBets(bets, (e) => {
    const p = e.bet.probability;
    if (p == null || p <= 0) return null;
    const ev = ((p / 100) * e.bet.odds - 1) * 100;
    const lo = Math.floor((ev + 1e-9) / 10) * 10;
    return { key: String(lo), label: `${lo}% – ${lo + 10}%` };
  });
  return rows.sort((a, b) => Number(a.key) - Number(b.key));
}

export type PeriodDimension = 'weekday' | 'month' | 'hour' | 'year' | 'day';

const partsCache = new Map<string, Intl.DateTimeFormat>();

export interface DateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  /** 0 = domingo … 6 = sábado. */
  weekday: number;
}

/** Decompõe uma data ISO nas partes de calendário de um fuso IANA. */
export function dateParts(iso: string, timeZone = 'UTC'): DateParts {
  let fmt = partsCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      weekday: 'short',
    });
    partsCache.set(timeZone, fmt);
  }
  const out: Record<string, string> = {};
  for (const p of fmt.formatToParts(new Date(iso))) out[p.type] = p.value;
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour),
    weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(out.weekday!),
  };
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** Chave de período de uma data: weekday "0".."6", month "YYYY-MM", hour "00".."23", year "YYYY", day "YYYY-MM-DD". */
export function periodKey(iso: string, dimension: PeriodDimension, timeZone = 'UTC'): string {
  const p = dateParts(iso, timeZone);
  switch (dimension) {
    case 'weekday':
      return String(p.weekday);
    case 'month':
      return `${p.year}-${pad(p.month)}`;
    case 'hour':
      return pad(p.hour);
    case 'year':
      return String(p.year);
    default:
      return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
  }
}

/** Agrupa por período (dia da semana, mês, hora, ano ou dia) no fuso informado. */
export function byPeriod<B extends CalcBet>(
  bets: readonly EvaluatedBet<B>[],
  dimension: PeriodDimension,
  timeZone = 'UTC',
): GroupRow[] {
  const seed =
    dimension === 'weekday'
      ? [1, 2, 3, 4, 5, 6, 0].map((d) => ({ key: String(d) }))
      : dimension === 'hour'
        ? Array.from({ length: 24 }, (_, h) => ({ key: pad(h) }))
        : [];
  const rows = groupBets(bets, (e) => periodKey(e.bet.placedAt, dimension, timeZone), seed);
  if (dimension === 'weekday' || dimension === 'hour') return rows;
  return rows.sort((a, b) => (a.key < b.key ? -1 : 1));
}

export interface CalendarDay {
  date: string;
  bets: number;
  profit: number;
  staked: number;
}

export interface CalendarMonth {
  month: string;
  days: CalendarDay[];
  profit: number;
  bets: number;
}

/** Calendário de um mês ("YYYY-MM"): lucro e nº de apostas por dia. */
export function calendarMonth<B extends CalcBet>(
  bets: readonly EvaluatedBet<B>[],
  month: string,
  timeZone = 'UTC',
): CalendarMonth {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const map = new Map<string, { bets: number; profit: Sum; staked: Sum }>();
  for (const e of bets) {
    const key = periodKey(e.bet.placedAt, 'day', timeZone);
    if (!key.startsWith(month)) continue;
    let d = map.get(key);
    if (!d) map.set(key, (d = { bets: 0, profit: new Sum(), staked: new Sum() }));
    d.bets++;
    d.profit.add(e.profit);
    d.staked.add(betExposure(e.bet));
  }
  const total = new Sum();
  let count = 0;
  const days: CalendarDay[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const date = `${month}-${pad(d)}`;
    const v = map.get(date);
    days.push({
      date,
      bets: v?.bets ?? 0,
      profit: v?.profit.value ?? 0,
      staked: v?.staked.value ?? 0,
    });
    total.add(v?.profit.value ?? 0);
    count += v?.bets ?? 0;
  }
  return { month, days, profit: total.value, bets: count };
}
