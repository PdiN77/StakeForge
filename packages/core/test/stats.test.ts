import { describe, expect, it } from 'vitest';
import {
  computeStats,
  downsample,
  equityCurve,
  evaluateBets,
  maxDrawdown,
  sortChronologically,
  streaks,
  timeWeightedReturn,
  xirr,
  type CalcBet,
  type Transaction,
} from '../src/index.js';
import { bet } from './helpers.js';

const d = (day: number, hour = 12) => new Date(Date.UTC(2026, 5, day, hour)).toISOString();

describe('fixture golden — agregados do mapa técnico', () => {
  // Reproduz os agregados de "Super Odds P": lucro bruto 192434,79, perda bruta 135009,68,
  // apostado 222177,30, banca 10000, 475,00 em curso.
  const bets: CalcBet[] = [
    bet({ status: 'cashout', stake: 87167.62, cashoutValue: 279602.41, odds: 3.2, placedAt: d(1) }),
    bet({ status: 'lost', stake: 135009.68, odds: 1.9, placedAt: d(2) }),
    bet({ status: 'pending', stake: 250, odds: 5.26, placedAt: d(3) }),
    bet({ status: 'pending', stake: 225, odds: 2, placedAt: d(3, 13) }),
  ];
  const s = computeStats(bets, { initialBankroll: 10000 });
  it('lucro líquido = bruto − perda', () => {
    expect(s.grossProfit).toBe(192434.79);
    expect(s.grossLoss).toBe(135009.68);
    expect(s.profit).toBe(57425.11);
  });
  it('apostado e ROI 25,85%', () => {
    expect(s.totalStaked).toBe(222177.3);
    expect((s.roi! * 100).toFixed(2)).toBe('25.85');
  });
  it('Progressão 574,25%', () => expect((s.progression! * 100).toFixed(2)).toBe('574.25'));
  it('capital 66950,11 com 475,00 em curso', () => {
    expect(s.openStake).toBe(475);
    expect(s.currentCapital).toBe(66950.11);
  });
  it('fator de lucro 1,43 e relação valor/lucro 3,87', () => {
    expect(s.profitFactor!.toFixed(2)).toBe('1.43');
    expect(s.stakeToProfitRatio!.toFixed(2)).toBe('3.87');
  });
  it('contagens por resultado somam o total', () => {
    const total = Object.values(s.byOutcome).reduce((a, b) => a + b, 0);
    expect(total).toBe(s.betCount);
    expect(s.betCount).toBe(4);
    expect(s.pendingCount).toBe(2);
  });
});

describe('casos de borda', () => {
  it('zero apostas', () => {
    const s = computeStats([], { initialBankroll: 1000 });
    expect(s.betCount).toBe(0);
    expect(s.roi).toBeNull();
    expect(s.hitRate).toBeNull();
    expect(s.progression).toBe(0);
    expect(s.currentCapital).toBe(1000);
    expect(s.betsPerDay).toBeNull();
    expect(s.irr).toBeNull();
    expect(s.maxDrawdown).toBe(0);
    expect(s.firstBetAt).toBeNull();
  });
  it('só pendentes: fora de tudo, exceto valor em curso', () => {
    const s = computeStats(
      [bet({ status: 'pending', stake: 50 }), bet({ status: 'pending', stake: 25 })],
      {
        initialBankroll: 1000,
      },
    );
    expect(s.settledCount).toBe(0);
    expect(s.totalStaked).toBe(0);
    expect(s.profit).toBe(0);
    expect(s.roi).toBeNull();
    expect(s.openStake).toBe(75);
    expect(s.currentCapital).toBe(925);
    expect(s.averageOdds).toBeNull();
  });
  it('só voids: sem taxa de acerto, ROI 0', () => {
    const s = computeStats([bet({ status: 'void' }), bet({ status: 'void' })], {
      initialBankroll: 1000,
    });
    expect(s.hitRate).toBeNull();
    expect(s.roi).toBe(0);
    expect(s.profitFactor).toBeNull();
    expect(s.stakeToProfitRatio).toBeNull();
  });
  it('sem banca inicial: progressão e TWR nulos', () => {
    const s = computeStats([bet({ status: 'won' })]);
    expect(s.progression).toBeNull();
    expect(s.twr).toBeNull();
  });
});

describe('taxa de acerto única', () => {
  it('meio = 0,5; cashout pelo sinal; void excluído', () => {
    const s = computeStats([
      bet({ status: 'won' }),
      bet({ status: 'won' }),
      bet({ status: 'lost' }),
      bet({ status: 'half_won' }),
      bet({ status: 'half_lost' }),
      bet({ status: 'void' }),
      bet({ status: 'cashout', cashoutValue: 150 }),
      bet({ status: 'cashout', cashoutValue: 40 }),
      bet({ status: 'cashout', cashoutValue: 100 }),
      bet({ status: 'pending' }),
    ]);
    expect(s.wins).toBe(3.5);
    expect(s.losses).toBe(2.5);
    expect(s.hitRate).toBeCloseTo(3.5 / 6, 12);
    expect(s.byOutcome).toMatchObject({
      win: 2,
      loss: 1,
      half_win: 1,
      half_loss: 1,
      void: 1,
      cashout_pos: 1,
      cashout_neg: 1,
      cashout_even: 1,
      pending: 1,
    });
  });
});

describe('métricas agregadas', () => {
  const bets = [
    bet({ status: 'won', odds: 2, stake: 100, placedAt: d(1), closingOdds: 1.9, probability: 55 }),
    bet({ status: 'lost', odds: 3, stake: 50, placedAt: d(1, 18), closingOdds: 3.2 }),
    bet({ status: 'won', odds: 1.5, stake: 200, placedAt: d(3), closingOdds: 1.5 }),
    bet({ status: 'lost', odds: 2.5, stake: 300, placedAt: d(4) }),
    bet({ status: 'pending', odds: 2, stake: 40, placedAt: d(10) }),
  ];
  const s = computeStats(bets, { initialBankroll: 1000 });
  it('somas e médias', () => {
    expect(s.totalStaked).toBe(650);
    expect(s.profit).toBe(-150);
    expect(s.averageStake).toBe(162.5);
    expect(s.averageProfit).toBe(-37.5);
    expect(s.averageOdds).toBe(2.25);
    expect(s.weightedAverageOdds).toBeCloseTo((200 + 150 + 300 + 750) / 650, 10);
    expect(s.biggestWin).toBe(100);
    expect(s.biggestLoss).toBe(300);
    expect(s.biggestStake).toBe(300);
  });
  it('apostas por dia = n / dias entre primeira e última (inclusive)', () => {
    expect(s.betsPerDay).toBe(0.5);
  });
  it('CLV simples, ponderado e contagens', () => {
    const c1 = 2 / 1.9 - 1;
    const c2 = 3 / 3.2 - 1;
    expect(s.clvCount).toBe(3);
    expect(s.clvAbove).toBe(1);
    expect(s.clvBelow).toBe(1);
    expect(s.clv).toBeCloseTo((c1 + c2 + 0) / 3, 5);
    expect(s.clvWeighted).toBeCloseTo((c1 * 100 + c2 * 50) / 350, 5);
  });
  it('compara a cotação de fechamento mantendo a comissão paga', () => {
    const result = computeStats([
      bet({ status: 'won', odds: 2, closingOdds: 1.8, stake: 10, commission: 10, placedAt: d(1) }),
    ]);
    expect(result.commissions).toBe(1);
    expect(result.profit).toBe(9);
    expect(result.closingProfit).toBe(7);
    expect(result.closingRoi).toBeCloseTo(0.7);
    expect(result.averageSelectionOdds).toBe(2);
  });
  it('lucro esperado', () => expect(s.expectedProfit).toBeCloseTo(10, 6));
  it('drawdown pico→vale em valor e %', () => {
    expect(s.maxDrawdown).toBe(300);
    expect(s.maxDrawdownPct).toBeCloseTo(300 / 1150, 10);
  });
  it('apostas por dia respeita o fuso', () => {
    const tz = computeStats(
      [
        bet({ placedAt: '2026-06-01T02:00:00.000Z' }),
        bet({ placedAt: '2026-06-01T23:00:00.000Z' }),
      ],
      { timeZone: 'America/Cuiaba' },
    );
    expect(tz.betsPerDay).toBe(1);
  });
});

describe('sequências', () => {
  const o = [
    'win',
    'win',
    'void',
    'win',
    'loss',
    'loss',
    'cashout_even',
    'loss',
    'pending',
    'half_win',
  ] as const;
  it('void não quebra (padrão)', () => expect(streaks(o)).toEqual({ win: 3, loss: 3 }));
  it('void quebra quando configurado', () => expect(streaks(o, true)).toEqual({ win: 2, loss: 2 }));
  it('ordem cronológica, não a de entrada', () => {
    const s = computeStats([
      bet({ status: 'lost', placedAt: d(3) }),
      bet({ status: 'won', placedAt: d(1) }),
      bet({ status: 'won', placedAt: d(2) }),
      bet({ status: 'lost', placedAt: d(4) }),
    ]);
    expect(s.longestWinStreak).toBe(2);
    expect(s.longestLossStreak).toBe(2);
    const sorted = sortChronologically(
      evaluateBets([bet({ placedAt: d(2) }), bet({ placedAt: d(1) })]),
    );
    expect(sorted[0]!.bet.placedAt).toBe(d(1));
  });
});

describe('drawdown', () => {
  it('curva vazia e monotônica', () => {
    expect(maxDrawdown([])).toEqual({ value: 0, pct: null });
    expect(maxDrawdown([1, 2, 3]).value).toBe(0);
  });
  it('maior queda', () => {
    expect(maxDrawdown([100, 150, 90, 120, 60, 200])).toEqual({ value: 90, pct: 0.6 });
    expect(maxDrawdown([0, -50]).pct).toBeNull();
  });
});

describe('curva de capital e transações', () => {
  const txs: Transaction[] = [
    { type: 'deposit', amount: 500, date: d(2) },
    { type: 'withdrawal', amount: 200, date: d(4) },
  ];
  const bets = [
    bet({ status: 'won', odds: 2, stake: 100, placedAt: d(1) }),
    bet({ status: 'won', odds: 2, stake: 150, placedAt: d(3) }),
    bet({ status: 'pending', stake: 10, placedAt: d(5) }),
  ];
  it('pontos em ordem, com fluxos', () => {
    const curve = equityCurve(evaluateBets(bets), 1000, txs);
    expect(curve.map((p) => p.capital)).toEqual([1000, 1100, 1600, 1750, 1550]);
    expect(curve.map((p) => p.profit)).toEqual([0, 100, 100, 250, 250]);
    expect(curve[4]!.bets).toBe(2);
    expect(equityCurve([], 1000)).toEqual([]);
  });
  it('depósitos/retiradas entram no capital e não no lucro/ROI', () => {
    const s = computeStats(bets, { initialBankroll: 1000, transactions: txs });
    expect(s.profit).toBe(250);
    expect(s.roi).toBe(1);
    expect(s.deposits).toBe(500);
    expect(s.withdrawals).toBe(200);
    expect(s.currentCapital).toBe(1000 + 500 - 200 + 250 - 10);
    expect(s.progression).toBe(0.25);
  });
  it('TWR com depósito no meio do período', () => {
    const s = computeStats(bets, { initialBankroll: 1000, transactions: txs });
    // período 1: 100/1000; período 2: 150/1600; período 3: sem lucro
    expect(s.twr).toBeCloseTo(1.1 * (1 + 150 / 1600) - 1, 12);
  });
  it('downsample preserva extremos', () => {
    const pts = Array.from({ length: 1000 }, (_, i) => i);
    const out = downsample(pts, 50);
    expect(out).toHaveLength(50);
    expect(out[0]).toBe(0);
    expect(out[49]).toBe(999);
    expect(downsample([1, 2], 50)).toEqual([1, 2]);
    expect(downsample(pts, 1)).toHaveLength(1000);
  });
});

describe('TWR', () => {
  it('sem fluxos = progressão', () => {
    expect(
      timeWeightedReturn(1000, [
        { date: d(1), profit: 100 },
        { date: d(2), profit: 150 },
      ]),
    ).toBeCloseTo(0.25, 12);
  });
  it('sem eventos = 0', () => expect(timeWeightedReturn(1000, [])).toBe(0));
  it('capital inicial ≤ 0 com lucro → null', () => {
    expect(timeWeightedReturn(0, [{ date: d(1), profit: 10 }])).toBeNull();
    expect(
      timeWeightedReturn(100, [
        { date: d(1), profit: -100 },
        { date: d(2), flow: -0 },
        { date: d(3), flow: 0.0001 },
        { date: d(4), profit: 5 },
      ]),
    ).not.toBeNull();
    expect(
      timeWeightedReturn(100, [
        { date: d(1), flow: -100 },
        { date: d(2), profit: 5 },
      ]),
    ).toBeNull();
    expect(
      timeWeightedReturn(0, [
        { date: d(1), profit: 5 },
        { date: d(2), flow: 10 },
      ]),
    ).toBeNull();
  });
  it('banca zero começando por depósito', () => {
    expect(
      timeWeightedReturn(0, [
        { date: d(1), flow: 500 },
        { date: d(2), profit: 50 },
      ]),
    ).toBeCloseTo(0.1, 12);
  });
});

describe('TIR (XIRR)', () => {
  it('+10% em um ano', () => {
    const r = xirr([
      { amount: -1000, date: '2025-01-01T00:00:00Z' },
      { amount: 1100, date: '2026-01-01T00:00:00Z' },
    ]);
    expect(r).toBeCloseTo(0.1, 6);
  });
  it('fluxos múltiplos', () => {
    const flows = [
      { amount: -10000, date: '2026-01-01T00:00:00Z' },
      { amount: 2750, date: '2026-03-01T00:00:00Z' },
      { amount: 4250, date: '2026-10-30T00:00:00Z' },
      { amount: 3250, date: '2027-02-15T00:00:00Z' },
      { amount: 2750, date: '2027-04-01T00:00:00Z' },
    ];
    const r = xirr(flows)!;
    expect(r).toBeCloseTo(0.3749, 3);
    // a taxa zera o valor presente líquido
    const t0 = Date.parse(flows[0]!.date);
    const npv = flows.reduce(
      (s, f) => s + f.amount / Math.pow(1 + r, (Date.parse(f.date) - t0) / (365 * 86_400_000)),
      0,
    );
    expect(Math.abs(npv)).toBeLessThan(1e-3);
  });
  it('retorno enorme em prazo curto não é truncado (bisseção)', () => {
    const r = xirr([
      { amount: -10000, date: '2026-06-01T00:00:00Z' },
      { amount: 67425.11, date: '2026-09-30T00:00:00Z' },
    ]);
    expect(r).not.toBeNull();
    expect(r!).toBeGreaterThan(10);
    expect(10000 * Math.pow(1 + r!, 121 / 365)).toBeCloseTo(67425.11, 0);
  });
  it('perda forte em prazo curto', () => {
    const r = xirr([
      { amount: -1000, date: '2026-01-01T00:00:00Z' },
      { amount: 500, date: '2026-02-01T00:00:00Z' },
    ]);
    expect(r).not.toBeNull();
    expect(r!).toBeLessThan(-0.99);
  });
  it('não converge → null (nunca um teto fixo)', () => {
    expect(xirr([])).toBeNull();
    expect(xirr([{ amount: -100, date: '2026-01-01' }])).toBeNull();
    expect(
      xirr([
        { amount: -100, date: '2026-01-01' },
        { amount: -50, date: '2026-06-01' },
      ]),
    ).toBeNull();
    expect(
      xirr([
        { amount: 100, date: '2026-01-01' },
        { amount: 50, date: '2026-06-01' },
      ]),
    ).toBeNull();
    expect(
      xirr([
        { amount: -100, date: '2026-01-01' },
        { amount: 150, date: '2026-01-01' },
      ]),
    ).toBeNull();
    expect(
      xirr([
        { amount: -100, date: 'x' },
        { amount: 150, date: '2026-01-01' },
      ]),
    ).toBeNull();
    expect(
      xirr([
        { amount: -1000, date: '2026-01-01' },
        { amount: 0, date: '2026-02-01' },
        { amount: 1e-300, date: '2026-02-02' },
      ]),
    ).toBeNull();
  });
  it('nas estatísticas: real ou null', () => {
    const s = computeStats(
      [
        bet({ status: 'won', odds: 2, stake: 100, placedAt: '2026-01-01T00:00:00Z' }),
        bet({ status: 'won', odds: 2, stake: 100, placedAt: '2027-01-01T00:00:00Z' }),
      ],
      { initialBankroll: 1000, startDate: '2026-01-01T00:00:00Z' },
    );
    expect(s.irr).toBeCloseTo(0.2, 6);
    const same = computeStats([bet({ status: 'won', placedAt: d(1) })], { initialBankroll: 1000 });
    expect(same.irr).toBeNull();
    const withTx = computeStats(
      [bet({ status: 'won', odds: 2, stake: 100, placedAt: '2026-01-01T00:00:00Z' })],
      {
        initialBankroll: 1000,
        transactions: [
          { type: 'withdrawal', amount: 100, date: '2026-07-01T00:00:00Z' },
          { type: 'deposit', amount: 50, date: '2026-03-01T00:00:00Z' },
        ],
      },
    );
    expect(withTx.irr).not.toBeNull();
  });
});

describe('aposta cancelada', () => {
  it('não entra em lucro, valor apostado, acerto, stake aberto nem curva', () => {
    const s = computeStats(
      [bet({ status: 'won' }), bet({ status: 'cancelled' }), bet({ status: 'pending' })],
      { initialBankroll: 1000 },
    );
    expect(s.betCount).toBe(3);
    expect(s.settledCount).toBe(1);
    expect(s.pendingCount).toBe(1);
    expect(s.byOutcome.cancelled).toBe(1);
    expect(s.profit).toBe(100);
    expect(s.totalStaked).toBe(100);
    expect(s.currentCapital).toBe(1000);
    expect(s.pendingReturn).toBe(200);
    expect(s.pendingProfit).toBe(100);
    expect(s.biggestWonOdds).toBe(2);
  });
});
