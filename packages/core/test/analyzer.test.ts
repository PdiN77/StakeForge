import { describe, expect, it } from 'vitest';
import {
  ODDS_RANGES,
  betFilter,
  byEvRange,
  byFormat,
  byOddsRange,
  byOutcome,
  byPeriod,
  byStakeRange,
  calendarMonth,
  dateParts,
  evaluateBets,
  filterBets,
  groupBets,
  hasActiveFilters,
  periodKey,
  stakeRanges,
  type FilterableBet,
} from '../src/index.js';
import { bet } from './helpers.js';

const d = (day: number, hour = 12) => new Date(Date.UTC(2026, 5, day, hour)).toISOString();
const fb = (p: Partial<FilterableBet>): FilterableBet => ({ ...bet(p), ...p }) as FilterableBet;

const bets = evaluateBets([
  fb({ status: 'won', odds: 1.1, stake: 10, placedAt: d(1), sportId: 1, probability: 95 }),
  fb({ status: 'lost', odds: 1.99, stake: 20, placedAt: d(2), sportId: 1, probability: 60 }),
  fb({ status: 'won', odds: 2, stake: 30, placedAt: d(2, 20), sportId: 2 }),
  fb({ status: 'void', odds: 9, stake: 40, placedAt: d(7), sportId: 2, type: 'multiple' }),
  fb({ status: 'cashout', cashoutValue: 70, odds: 12, stake: 50, placedAt: d(8), sportId: null }),
  fb({ status: 'pending', odds: 3.5, stake: 110, placedAt: d(9), sportId: 1, probability: 20 }),
]);

describe('agrupamento', () => {
  it('por dimensão, com participação e nulos', () => {
    const rows = groupBets(bets, (e) =>
      e.bet.sportId == null ? { key: 'none', label: 'Sem esporte' } : String(e.bet.sportId),
    );
    const one = rows.find((r) => r.key === '1')!;
    expect(one.bets).toBe(3);
    expect(one.settled).toBe(2);
    expect(one.staked).toBe(30);
    expect(one.profit).toBe(-19);
    expect(one.roi).toBeCloseTo(-19 / 30, 12);
    expect(one.hitRate).toBe(0.5);
    expect(one.averageOdds).toBeCloseTo(1.545, 10);
    expect(one.share).toBe(0.5);
    expect(rows.find((r) => r.key === 'none')!.label).toBe('Sem esporte');
    expect(groupBets(bets, () => null)).toEqual([]);
  });
  it('por status: soma SEMPRE igual ao total', () => {
    const rows = byOutcome(bets);
    expect(rows.reduce((s, r) => s + r.bets, 0)).toBe(bets.length);
    expect(rows.find((r) => r.key === 'pending')!.bets).toBe(1);
    expect(rows.find((r) => r.key === 'cashout_pos')!.bets).toBe(1);
    expect(rows.some((r) => r.key === 'half_win')).toBe(false);
    expect(rows.find((r) => r.key === 'cashout_neg')!.bets).toBe(0);
  });
  it('por formato', () => {
    const rows = byFormat(bets);
    expect(rows[0]).toMatchObject({ key: 'single', bets: 5 });
    expect(rows[1]).toMatchObject({ key: 'multiple', bets: 1 });
  });
});

describe('faixas', () => {
  it('faixas de odd fixas (11) e limites', () => {
    expect(ODDS_RANGES).toHaveLength(11);
    expect(ODDS_RANGES[0]!.label).toBe('1.00 – 1.20');
    expect(ODDS_RANGES[10]!.label).toBe('9.00+');
    const rows = byOddsRange(bets);
    const keyOf = (k: string) => rows.find((r) => r.key === k)?.bets;
    expect(keyOf('1.00-1.20')).toBe(1);
    expect(keyOf('1.80-2.00')).toBe(1);
    expect(keyOf('2.00-2.50')).toBe(1);
    expect(keyOf('9.00-max')).toBe(2);
    expect(rows.reduce((s, r) => s + r.bets, 0)).toBe(bets.length);
  });
  it('5 faixas iguais de valor entre min e max', () => {
    const r = stakeRanges([10, 110]);
    expect(r).toHaveLength(5);
    expect(r.map((x) => x.min)).toEqual([10, 30, 50, 70, 90]);
    expect(r[4]!.max).toBe(110);
    expect(stakeRanges([])).toEqual([]);
    expect(stakeRanges([50, 50])).toHaveLength(1);
    const rows = byStakeRange(bets);
    expect(rows.map((x) => x.bets)).toEqual([2, 2, 1, 0, 1]);
    expect(byStakeRange(evaluateBets([fb({ stake: 50 }), fb({ stake: 50 })]))[0]!.bets).toBe(2);
  });
  it('faixas de EV de 10 em 10 pontos', () => {
    const rows = byEvRange(bets);
    // 0,95×1,1−1 = 4,5% → 0–10; 0,6×1,99−1 = 19,4% → 10–20; 0,2×3,5−1 = −30% → −30–−20
    expect(rows.map((r) => r.key)).toEqual(['-30', '0', '10']);
    expect(rows[0]!.label).toBe('-30% – -20%');
    expect(rows.reduce((s, r) => s + r.bets, 0)).toBe(3);
  });
});

describe('período', () => {
  it('partes de data por fuso', () => {
    expect(dateParts('2026-06-01T02:30:00.000Z', 'America/Cuiaba')).toEqual({
      year: 2026,
      month: 5,
      day: 31,
      hour: 22,
      weekday: 0,
    });
    expect(dateParts('2026-06-01T02:30:00.000Z')).toMatchObject({ day: 1, hour: 2, weekday: 1 });
    expect(periodKey(d(2), 'weekday')).toBe('2');
    expect(periodKey(d(2), 'month')).toBe('2026-06');
    expect(periodKey(d(2, 5), 'hour')).toBe('05');
    expect(periodKey(d(2), 'year')).toBe('2026');
    expect(periodKey(d(2), 'day')).toBe('2026-06-02');
  });
  it('dia da semana começa na segunda e tem 7 linhas', () => {
    const rows = byPeriod(bets, 'weekday');
    expect(rows.map((r) => r.key)).toEqual(['1', '2', '3', '4', '5', '6', '0']);
    expect(rows.reduce((s, r) => s + r.bets, 0)).toBe(bets.length);
    expect(rows.find((r) => r.key === '2')!.bets).toBe(3);
  });
  it('hora (24 linhas), mês e ano', () => {
    expect(byPeriod(bets, 'hour')).toHaveLength(24);
    expect(byPeriod(bets, 'month')).toHaveLength(1);
    expect(byPeriod(bets, 'year')[0]!.key).toBe('2026');
    const multi = evaluateBets([
      fb({ placedAt: '2026-07-01T12:00:00Z' }),
      fb({ placedAt: '2026-05-01T12:00:00Z' }),
    ]);
    expect(byPeriod(multi, 'month').map((r) => r.key)).toEqual(['2026-05', '2026-07']);
  });
  it('calendário mensal', () => {
    const cal = calendarMonth(bets, '2026-06');
    expect(cal.days).toHaveLength(30);
    expect(cal.days[1]).toEqual({ date: '2026-06-02', bets: 2, profit: 10, staked: 50 });
    expect(cal.bets).toBe(6);
    expect(cal.profit).toBe(1 - 20 + 30 + 0 + 20);
    expect(calendarMonth(bets, '2026-02').days).toHaveLength(28);
    expect(calendarMonth(bets, '2026-02').bets).toBe(0);
  });
});

describe('filtros', () => {
  const raw: FilterableBet[] = [
    fb({
      status: 'won',
      odds: 1.5,
      stake: 10,
      placedAt: d(1),
      eventAt: d(2),
      event: 'Flamengo x Grêmio',
      sportId: 1,
      competitionId: 1,
      bookmakerId: 1,
      tipsterId: 1,
      categoryId: 1,
      betTypeId: 1,
      methodId: 1,
      probability: 70,
      live: true,
    }),
    fb({
      status: 'lost',
      odds: 3,
      stake: 100,
      placedAt: d(5),
      event: 'Lakers x Clippers',
      comment: 'over',
      sportId: 2,
      type: 'multiple',
      selections: [{ odds: 3, status: 'lost', event: 'Celtics' }],
      freeBet: true,
    }),
    fb({
      status: 'pending',
      odds: 2,
      stake: 50,
      placedAt: d(9, 23),
      eventAt: d(10),
      sportId: 1,
      probability: 40,
    }),
  ];
  const run = (f: Parameters<typeof filterBets>[1]) => filterBets(raw, f).length;
  it('sem filtro devolve tudo', () => {
    expect(hasActiveFilters({})).toBe(false);
    expect(hasActiveFilters({ timeZone: 'UTC', status: [], search: '' })).toBe(false);
    expect(hasActiveFilters({ status: ['won'] })).toBe(true);
    expect(run({})).toBe(3);
  });
  it('datas (dia inteiro inclusivo e ISO)', () => {
    expect(run({ from: '2026-06-05' })).toBe(2);
    expect(run({ to: '2026-06-05' })).toBe(2);
    expect(run({ from: '2026-06-02', to: '2026-06-08' })).toBe(1);
    expect(run({ from: d(9, 23) })).toBe(1);
    expect(run({ eventFrom: '2026-06-03' })).toBe(1);
    expect(run({ eventTo: '2026-06-03' })).toBe(1);
    expect(run({ day: '2026-06-05' })).toBe(1);
    expect(run({ day: '2026-06-09', timeZone: 'Asia/Tokyo' })).toBe(0);
  });
  it('texto, status, tipo e dimensões', () => {
    expect(run({ search: 'flamengo' })).toBe(1);
    expect(run({ search: 'OVER' })).toBe(1);
    expect(run({ search: 'celtics' })).toBe(1);
    expect(run({ status: ['won', 'lost'] })).toBe(2);
    expect(run({ type: ['multiple'] })).toBe(1);
    expect(run({ sportId: [1] })).toBe(2);
    for (const k of [
      'competitionId',
      'bookmakerId',
      'tipsterId',
      'categoryId',
      'betTypeId',
      'methodId',
    ] as const) {
      expect(run({ [k]: [1] })).toBe(1);
    }
  });
  it('faixas numéricas, EV e flags', () => {
    expect(run({ oddsMin: 2 })).toBe(2);
    expect(run({ oddsMax: 2 })).toBe(2);
    expect(run({ stakeMin: 50 })).toBe(2);
    expect(run({ stakeMax: 50 })).toBe(2);
    expect(run({ evMin: 0 })).toBe(1);
    expect(run({ evMax: 0 })).toBe(1);
    expect(run({ live: true })).toBe(1);
    expect(run({ live: false })).toBe(2);
    expect(run({ freeBet: true })).toBe(1);
    expect(raw.filter(betFilter({ status: ['pending'] }))).toHaveLength(1);
  });
});
