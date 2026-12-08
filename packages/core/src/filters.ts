import { periodKey } from './analyzer.js';
import type { BetStatus, BetType, CalcBet, TransactionType } from './types.js';

/** Aposta com as dimensões usadas por filtros e pelo Analyzer. */
export interface FilterableBet extends CalcBet {
  event?: string | null;
  comment?: string | null;
  sportId?: number | null;
  competitionId?: number | null;
  bookmakerId?: number | null;
  tipsterId?: number | null;
  categoryId?: number | null;
  betTypeId?: number | null;
  methodId?: number | null;
  live?: boolean;
}

/** Filtros aceitos pela UI e por todos os endpoints de leitura. */
export interface BetFilters {
  /** Data da aposta (ISO ou YYYY-MM-DD), inclusivo. */
  from?: string;
  to?: string;
  eventFrom?: string;
  eventTo?: string;
  /** Dia exato de calendário (YYYY-MM-DD) no fuso informado. */
  day?: string;
  search?: string;
  status?: BetStatus[];
  type?: BetType[];
  sportId?: number[];
  competitionId?: number[];
  bookmakerId?: number[];
  tipsterId?: number[];
  categoryId?: number[];
  betTypeId?: number[];
  methodId?: number[];
  oddsMin?: number;
  oddsMax?: number;
  stakeMin?: number;
  stakeMax?: number;
  /** EV em % (ex.: 5 = +5%). */
  evMin?: number;
  evMax?: number;
  live?: boolean;
  freeBet?: boolean;
  transactionType?: TransactionType[];
  timeZone?: string;
}

function bound(value: string, end: boolean): number {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return Date.parse(value + (end ? 'T23:59:59.999Z' : 'T00:00:00.000Z'));
  }
  return Date.parse(value);
}

function has<T>(list: T[] | undefined): list is T[] {
  return Array.isArray(list) && list.length > 0;
}

/** Indica se há algum filtro ativo. */
export function hasActiveFilters(f: BetFilters): boolean {
  return Object.entries(f).some(
    ([k, v]) =>
      k !== 'timeZone' && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0),
  );
}

/** Cria o predicado de filtro. Os mesmos filtros valem para lista, KPIs, gráfico e estatísticas. */
export function betFilter<B extends FilterableBet>(f: BetFilters): (bet: B) => boolean {
  const from = f.from ? bound(f.from, false) : null;
  const to = f.to ? bound(f.to, true) : null;
  const eventFrom = f.eventFrom ? bound(f.eventFrom, false) : null;
  const eventTo = f.eventTo ? bound(f.eventTo, true) : null;
  const search = f.search?.trim().toLowerCase() || null;
  const idCheck = (list: number[] | undefined, value: number | null | undefined): boolean =>
    !has(list) || (value != null && list.includes(value));

  return (b) => {
    if (has(f.transactionType)) return false;
    if (from !== null || to !== null) {
      const t = Date.parse(b.placedAt);
      if (from !== null && t < from) return false;
      if (to !== null && t > to) return false;
    }
    if (eventFrom !== null || eventTo !== null) {
      if (!b.eventAt) return false;
      const t = Date.parse(b.eventAt);
      if (eventFrom !== null && t < eventFrom) return false;
      if (eventTo !== null && t > eventTo) return false;
    }
    if (f.day && periodKey(b.placedAt, 'day', f.timeZone) !== f.day) return false;
    if (search) {
      const hay = `${b.event ?? ''} ${b.comment ?? ''} ${(b.selections ?? [])
        .map((s) => s.event ?? '')
        .join(' ')}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    if (has(f.status) && !f.status.includes(b.status)) return false;
    if (has(f.type) && !f.type.includes(b.type)) return false;
    if (!idCheck(f.sportId, b.sportId)) return false;
    if (!idCheck(f.competitionId, b.competitionId)) return false;
    if (!idCheck(f.bookmakerId, b.bookmakerId)) return false;
    if (!idCheck(f.tipsterId, b.tipsterId)) return false;
    if (!idCheck(f.categoryId, b.categoryId)) return false;
    if (!idCheck(f.betTypeId, b.betTypeId)) return false;
    if (!idCheck(f.methodId, b.methodId)) return false;
    if (f.oddsMin !== undefined && b.odds < f.oddsMin) return false;
    if (f.oddsMax !== undefined && b.odds > f.oddsMax) return false;
    if (f.stakeMin !== undefined && b.stake < f.stakeMin) return false;
    if (f.stakeMax !== undefined && b.stake > f.stakeMax) return false;
    if (f.evMin !== undefined || f.evMax !== undefined) {
      if (b.probability == null || b.probability <= 0) return false;
      const ev = ((b.probability / 100) * b.odds - 1) * 100;
      if (f.evMin !== undefined && ev < f.evMin) return false;
      if (f.evMax !== undefined && ev > f.evMax) return false;
    }
    if (f.live !== undefined && Boolean(b.live) !== f.live) return false;
    if (f.freeBet !== undefined && Boolean(b.freeBet) !== f.freeBet) return false;
    return true;
  };
}

export function filterBets<B extends FilterableBet>(bets: readonly B[], filters: BetFilters): B[] {
  if (!hasActiveFilters(filters)) return [...bets];
  return bets.filter(betFilter<B>(filters));
}
