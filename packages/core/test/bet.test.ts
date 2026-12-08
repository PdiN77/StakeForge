import { describe, expect, it } from 'vitest';
import {
  betCommission,
  betOutcome,
  betPotential,
  betProfit,
  closingLineValue,
  combinations,
  combinedFactor,
  deriveMultipleStatus,
  evaluateBet,
  evaluateSystem,
  expectedProfit,
  expectedValue,
  impliedProbability,
  kellyFraction,
  multipleOdds,
  outcomeWeights,
  potentialProfit,
  potentialReturn,
  profitAtClosing,
  selectionFactor,
  systemOptions,
} from '../src/index.js';
import { bet } from './helpers.js';

describe('lucro por aposta — cada status', () => {
  it('ganha: stake×(odd−1)', () =>
    expect(betProfit(bet({ status: 'won', odds: 1.9, stake: 200 }))).toBe(180));
  it('perdida: −stake', () => expect(betProfit(bet({ status: 'lost', stake: 250 }))).toBe(-250));
  it('void: 0', () => expect(betProfit(bet({ status: 'void' }))).toBe(0));
  it('pendente: 0', () => expect(betProfit(bet({ status: 'pending' }))).toBe(0));
  it('meio ganha: stake/2×(odd−1)', () =>
    expect(betProfit(bet({ status: 'half_won', odds: 1.9, stake: 200 }))).toBe(90));
  it('meio perdida: −stake/2', () =>
    expect(betProfit(bet({ status: 'half_lost', stake: 200 }))).toBe(-100));
  it('cashout: valor − stake', () => {
    expect(betProfit(bet({ status: 'cashout', stake: 100, cashoutValue: 140 }))).toBe(40);
    expect(betProfit(bet({ status: 'cashout', stake: 100, cashoutValue: 60 }))).toBe(-40);
    expect(betProfit(bet({ status: 'cashout', stake: 100 }))).toBe(-100);
  });
  it('precisão decimal: 0,1 × 3 sem ruído binário', () => {
    expect(betProfit(bet({ status: 'won', odds: 1.3, stake: 0.1 }))).toBe(0.03);
    expect(betProfit(bet({ status: 'won', odds: 5.26, stake: 250 }))).toBe(1065);
  });
});

describe('Each-Way: retorno manual observado', () => {
  const eachWay = bet({ odds: 3.5, stake: 20, adjustments: { eachWayReturn: 56.4 } });

  it('troca o retorno só na vitória integral', () => {
    expect(betProfit(eachWay)).toBe(36.4);
    expect(betProfit({ ...eachWay, status: 'pending' })).toBe(0);
    expect(betProfit({ ...eachWay, status: 'lost' })).toBe(-20);
    expect(betProfit({ ...eachWay, status: 'half_won' })).toBe(25);
  });

  it('deduz comissão fixa, mas usa a cotação normal quando há bônus de ganho', () => {
    const withFee = { ...eachWay, adjustments: { eachWayReturn: 56.4, commissionAmount: 5 } };
    expect(betProfit(withFee)).toBe(31.4);
    expect(betCommission(withFee)).toBe(5);
    expect(betProfit({ ...withFee, adjustments: { ...withFee.adjustments, winBonus: 10 } })).toBe(
      55,
    );
    expect(betProfit({ ...eachWay, adjustments: { eachWayReturn: 56.4, side: 'lay' } })).toBe(20);
  });
});

describe('aposta grátis e comissão', () => {
  it('aposta grátis: ganho = stake×(odd−1), perda = 0', () => {
    expect(betProfit(bet({ status: 'won', odds: 3, stake: 50, freeBet: true }))).toBe(100);
    expect(betProfit(bet({ status: 'lost', stake: 50, freeBet: true }))).toBe(0);
    expect(betProfit(bet({ status: 'half_lost', stake: 50, freeBet: true }))).toBe(0);
    expect(betProfit(bet({ status: 'cashout', stake: 50, cashoutValue: 30, freeBet: true }))).toBe(
      30,
    );
  });
  it('comissão só sobre lucro positivo', () => {
    expect(betProfit(bet({ status: 'won', odds: 2, stake: 100, commission: 5 }))).toBe(95);
    expect(betProfit(bet({ status: 'lost', stake: 100, commission: 5 }))).toBe(-100);
    expect(
      betProfit(bet({ status: 'cashout', stake: 100, cashoutValue: 200, commission: 2 })),
    ).toBe(98);
    expect(betProfit(bet({ status: 'won', odds: 2, stake: 100, commission: 0 }))).toBe(100);
  });
  it('separa a comissão do retorno bruto e preserva o valor pago na comparação com o closing', () => {
    const settled = bet({ status: 'won', stake: 10, odds: 2, closingOdds: 1.8, commission: 10 });
    expect(betCommission(settled)).toBe(1);
    expect(profitAtClosing(settled)).toBe(7);
    expect(profitAtClosing({ ...settled, closingOdds: null })).toBe(9);
    expect(betCommission({ ...settled, status: 'lost' })).toBe(0);
  });
});

describe('múltipla', () => {
  const sels = [
    { odds: 2, status: 'won' as const },
    { odds: 1.5, status: 'won' as const },
    { odds: 3, status: 'void' as const },
  ];
  it('odd = Π odds; seleção void vira odd 1', () => {
    expect(multipleOdds(sels)).toBe(3);
    expect(
      multipleOdds([
        { odds: 2, status: 'pending' },
        { odds: 1.5, status: 'pending' },
      ]),
    ).toBe(3);
  });
  it('lucro com void', () => {
    expect(
      betProfit(bet({ type: 'multiple', status: 'won', odds: 9, stake: 10, selections: sels })),
    ).toBe(20);
  });
  it('uma seleção perdida perde tudo, mesmo com pendentes', () => {
    const s = [
      { odds: 2, status: 'lost' as const },
      { odds: 2, status: 'pending' as const },
    ];
    expect(combinedFactor(s)!.toNumber()).toBe(0);
    expect(deriveMultipleStatus(s)).toBe('lost');
    expect(
      betProfit(bet({ type: 'multiple', status: 'lost', odds: 4, stake: 10, selections: s })),
    ).toBe(-10);
  });
  it('meio ganha/meio perdida nas seleções', () => {
    expect(selectionFactor({ odds: 2, status: 'half_won' })!.toNumber()).toBe(1.5);
    expect(selectionFactor({ odds: 2, status: 'half_lost' })!.toNumber()).toBe(0.5);
    expect(selectionFactor({ odds: 2, status: 'pending' })).toBeNull();
    const hw = [
      { odds: 2, status: 'won' as const },
      { odds: 2, status: 'half_won' as const },
    ];
    expect(deriveMultipleStatus(hw)).toBe('half_won');
    expect(
      betProfit(bet({ type: 'multiple', status: 'half_won', odds: 4, stake: 10, selections: hw })),
    ).toBe(20);
    const hl = [
      { odds: 1.5, status: 'won' as const },
      { odds: 2, status: 'half_lost' as const },
    ];
    expect(deriveMultipleStatus(hl)).toBe('half_lost');
    const even = [
      { odds: 2, status: 'won' as const },
      { odds: 2, status: 'half_lost' as const },
    ];
    expect(deriveMultipleStatus(even)).toBe('void');
  });
  it('status derivado', () => {
    expect(deriveMultipleStatus([])).toBe('pending');
    expect(deriveMultipleStatus([{ odds: 2, status: 'pending' }])).toBe('pending');
    expect(deriveMultipleStatus([{ odds: 3, status: 'cancelled' }])).toBe('cancelled');
    expect(
      deriveMultipleStatus([
        { odds: 2, status: 'won' },
        { odds: 3, status: 'cancelled' },
      ]),
    ).toBe('won');
    expect(
      combinedFactor([
        { odds: 2, status: 'won' },
        { odds: 3, status: 'cancelled' },
      ])?.toNumber(),
    ).toBe(2);
    expect(deriveMultipleStatus([{ odds: 2, status: 'void' }])).toBe('void');
    expect(deriveMultipleStatus(sels)).toBe('won');
  });
  it('sem seleções liquidadas usa o status da aposta', () => {
    const pend = [
      { odds: 2, status: 'pending' as const },
      { odds: 1.5, status: 'pending' as const },
    ];
    expect(
      betProfit(bet({ type: 'multiple', status: 'won', odds: 3, stake: 10, selections: pend })),
    ).toBe(20);
    expect(betProfit(bet({ type: 'multiple', status: 'won', odds: 3, stake: 10 }))).toBe(20);
  });
});

it('estima o retorno de um sistema pendente pelas combinações, e não pelo produto de todas as odds', () => {
  const system = bet({
    type: 'system',
    status: 'pending',
    odds: 24,
    stake: 15,
    systemSizes: [2],
    selections: [2, 3, 4].map((odds) => ({ odds, status: 'pending' })),
  });
  expect(betPotential(system)).toEqual({ gross: 130, profit: 115 });
});

describe('sistema', () => {
  it('combinações', () => {
    expect(combinations(3, 2)).toEqual([
      [0, 1],
      [0, 2],
      [1, 2],
    ]);
    expect(combinations(4, 4)).toEqual([[0, 1, 2, 3]]);
    expect(combinations(3, 0)).toEqual([]);
    expect(combinations(2, 3)).toEqual([]);
    expect(combinations(6, 3)).toHaveLength(20);
  });
  it('opções por nº de seleções', () => {
    expect(systemOptions(3).map((o) => o.id)).toEqual(['1/3', '2/3', 'trixie', 'patent']);
    expect(systemOptions(4).map((o) => o.id)).toContain('yankee');
  });
  const sels = [
    { odds: 2, status: 'won' as const },
    { odds: 3, status: 'won' as const },
    { odds: 4, status: 'lost' as const },
  ];
  it('2/3: soma das combinações', () => {
    const r = evaluateSystem(sels, [2], 30);
    expect(r.stakePerCombination).toBe(10);
    expect(r.combinations).toHaveLength(3);
    expect(r.combinations.map((c) => c.profit)).toEqual([50, -10, -10]);
    expect(r.profit).toBe(30);
    expect(r.maxReturn).toBe(260);
    expect(
      betProfit(
        bet({ type: 'system', status: 'won', stake: 30, selections: sels, systemSizes: [2] }),
      ),
    ).toBe(30);
  });
  it('Trixie (2 e 3)', () => {
    const r = evaluateSystem(sels, [2, 3], 40);
    expect(r.combinations).toHaveLength(4);
    expect(r.profit).toBe(20);
  });
  it('pendente enquanto houver combinação pendente', () => {
    const p = [
      { odds: 2, status: 'won' as const },
      { odds: 3, status: 'pending' as const },
      { odds: 4, status: 'lost' as const },
    ];
    const r = evaluateSystem(p, [2], 30);
    expect(r.settled).toBe(false);
    expect(r.profit).toBeNull();
    expect(r.combinations[0]!.status).toBe('pending');
    expect(
      betProfit(
        bet({
          type: 'system',
          status: 'lost',
          odds: 2,
          stake: 30,
          selections: p,
          systemSizes: [2],
        }),
      ),
    ).toBe(-30);
  });
  it('sem combinações', () => {
    const r = evaluateSystem([], [2], 30);
    expect(r.settled).toBe(false);
    expect(r.stakePerCombination).toBe(0);
  });
  it('resultado do sistema pelo sinal do lucro', () => {
    const mk = (sizes: number[], s = sels) =>
      bet({ type: 'system', status: 'won', stake: 30, selections: s, systemSizes: sizes });
    expect(betOutcome(mk([2]))).toBe('win');
    expect(betOutcome(mk([3]))).toBe('loss');
    const even = [
      { odds: 2, status: 'won' as const },
      { odds: 2, status: 'lost' as const },
    ];
    expect(
      betOutcome(
        bet({ type: 'system', status: 'won', stake: 20, selections: even, systemSizes: [1] }),
      ),
    ).toBe('void');
  });
});

describe('resultado e pesos', () => {
  it('classifica', () => {
    expect(betOutcome(bet({ status: 'pending' }))).toBe('pending');
    expect(betOutcome(bet({ status: 'won' }))).toBe('win');
    expect(betOutcome(bet({ status: 'lost' }))).toBe('loss');
    expect(betOutcome(bet({ status: 'void' }))).toBe('void');
    expect(betOutcome(bet({ status: 'half_won' }))).toBe('half_win');
    expect(betOutcome(bet({ status: 'half_lost' }))).toBe('half_loss');
    expect(betOutcome(bet({ status: 'cashout', cashoutValue: 150 }))).toBe('cashout_pos');
    expect(betOutcome(bet({ status: 'cashout', cashoutValue: 50 }))).toBe('cashout_neg');
    expect(betOutcome(bet({ status: 'cashout', cashoutValue: 100 }))).toBe('cashout_even');
    expect(evaluateBet(bet({ status: 'won' }))).toMatchObject({ profit: 100, outcome: 'win' });
  });
  it('pesos da taxa de acerto', () => {
    expect(outcomeWeights('win')).toEqual({ win: 1, loss: 0 });
    expect(outcomeWeights('cashout_pos')).toEqual({ win: 1, loss: 0 });
    expect(outcomeWeights('loss')).toEqual({ win: 0, loss: 1 });
    expect(outcomeWeights('cashout_neg')).toEqual({ win: 0, loss: 1 });
    expect(outcomeWeights('half_win')).toEqual({ win: 0.5, loss: 0 });
    expect(outcomeWeights('half_loss')).toEqual({ win: 0, loss: 0.5 });
    expect(outcomeWeights('void')).toEqual({ win: 0, loss: 0 });
  });
});

describe('fórmulas unitárias', () => {
  it('ganho e lucro potencial (provas do mapa)', () => {
    expect(potentialReturn(250, 5.26)).toBe(1315);
    expect(potentialProfit(250, 5.26)).toBe(1065);
    expect(potentialReturn(200, 1.9)).toBe(380);
  });
  it('probabilidade implícita, EV, lucro esperado', () => {
    expect(impliedProbability(1.5)).toBeCloseTo(0.6667, 4);
    expect(expectedValue(0.55, 2)).toBe(0.1);
    expect(expectedProfit(100, 0.55, 2)).toBe(10);
  });
  it('Kelly', () => {
    expect(kellyFraction(0.55, 2)).toBeCloseTo(0.1, 10);
    expect(kellyFraction(0.4, 2)).toBeCloseTo(-0.2, 10);
    expect(kellyFraction(0.5, 1)).toBe(0);
  });
  it('CLV', () => expect(closingLineValue(2.1, 2)).toBe(0.05));
});
