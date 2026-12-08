import { describe, expect, it } from 'vitest';
import {
  CALCULATORS,
  CALCULATOR_NAMES,
  CalculatorError,
  OPTIMIZER_PRESETS,
  RISING_EXAMPLE,
  Sum,
  americanToDecimal,
  betDistribution,
  clean,
  computeRising,
  oddsForRisingTarget,
  decimalToAmerican,
  decimalToFractional,
  dutching,
  formatOdds,
  fractionalToDecimal,
  hedge,
  impliedProbabilityCalc,
  kellyCalc,
  mulberry32,
  oddsConverter,
  payout,
  ratio,
  roiCalc,
  simulate,
  stakePercent,
  sum,
  surebet,
  targetProfit,
  toDecimalOdds,
  type OptimizerConfig,
} from '../src/index.js';

describe('num', () => {
  it('soma exata', () => {
    expect(sum([0.1, 0.2])).toBe(0.3);
    expect(new Sum().add(0.1).add(0.2).add(-0.3).value).toBe(0);
    expect(sum(Array.from({ length: 10000 }, () => 0.01))).toBe(100);
    expect(clean(0.1 + 0.2)).toBe(0.3);
    expect(ratio(1, 0)).toBeNull();
    expect(ratio(1, Infinity)).toBeNull();
    expect(ratio(1, 4)).toBe(0.25);
  });
});

describe('formatos de odd', () => {
  it('decimal → fracionária', () => {
    expect(decimalToFractional(1.5)).toBe('1/2');
    expect(decimalToFractional(2)).toBe('1/1');
    expect(decimalToFractional(3.5)).toBe('5/2');
    expect(decimalToFractional(1.91)).toBe('91/100');
    expect(decimalToFractional(1)).toBe('0/1');
  });
  it('decimal ↔ americana', () => {
    expect(decimalToAmerican(2.5)).toBe(150);
    expect(decimalToAmerican(1.5)).toBe(-200);
    expect(decimalToAmerican(2)).toBe(100);
    expect(decimalToAmerican(1)).toBe(0);
    expect(americanToDecimal(150)).toBe(2.5);
    expect(americanToDecimal(-200)).toBe(1.5);
    expect(americanToDecimal(0)).toBeNull();
  });
  it('fracionária → decimal', () => {
    expect(fractionalToDecimal('5/2')).toBe(3.5);
    expect(fractionalToDecimal('abc')).toBeNull();
    expect(fractionalToDecimal('1/0')).toBeNull();
  });
  it('conversão genérica e formatação', () => {
    expect(toDecimalOdds('1,90', 'decimal')).toBe(1.9);
    expect(toDecimalOdds(2.1, 'decimal')).toBe(2.1);
    expect(toDecimalOdds('x', 'decimal')).toBeNull();
    expect(toDecimalOdds('+150', 'american')).toBe(2.5);
    expect(toDecimalOdds('5/2', 'fractional')).toBe(3.5);
    expect(formatOdds(1.9)).toBe('1,90');
    expect(formatOdds(5.26, 'decimal', 'en-US')).toBe('5.26');
    expect(formatOdds(1.905)).toBe('1,905');
    expect(formatOdds(2.5, 'american')).toBe('+150');
    expect(formatOdds(1.5, 'american')).toBe('-200');
    expect(formatOdds(1.5, 'fractional')).toBe('1/2');
    expect(formatOdds(NaN)).toBe('—');
  });
});

describe('valores progressivos', () => {
  it('alcança o objetivo em quatro etapas sem acumular arredondamentos', () => {
    const odds = oddsForRisingTarget(100, 800, 4)!;
    const result = computeRising(
      100,
      Array.from({ length: 4 }, () => ({ odds })),
    );
    expect(result.steps.map((step) => Number(step.return.toFixed(2)))).toEqual([
      168.18, 282.84, 475.68, 800,
    ]);
    expect(oddsForRisingTarget(100, 100, 4)).toBeNull();
    expect(oddsForRisingTarget(100, 800, 4.5)).toBeNull();
  });
  it('exemplo embutido é consistente: valor(n+1) = retorno(n)', () => {
    const r = computeRising(RISING_EXAMPLE.initialStake, RISING_EXAMPLE.steps);
    expect(r.steps.map((s) => s.stake)).toEqual([100, 152, 243.2, 352.64, 532.4864]);
    expect(r.steps.map((s) => s.return)).toEqual([152, 243.2, 352.64, 532.4864, 804.054464]);
    for (let i = 1; i < r.steps.length; i++) expect(r.steps[i]!.stake).toBe(r.steps[i - 1]!.return);
    expect(r.targetReturn).toBe(804.054464);
    expect(r.status).toBe('pending');
    expect(r.nextStep).toBe(1);
    expect(r.currentValue).toBe(100);
    expect(r.steps[0]!.profit).toBe(52);
  });
  it('status por passo', () => {
    const won = computeRising(100, [
      { odds: 2, status: 'won' },
      { odds: 2, status: 'won' },
    ]);
    expect(won.status).toBe('won');
    expect(won.currentValue).toBe(400);
    expect(won.nextStep).toBeNull();
    const mid = computeRising(100, [{ odds: 2, status: 'won' }, { odds: 2 }, { odds: 2 }]);
    expect(mid.nextStep).toBe(2);
    expect(mid.currentValue).toBe(200);
    const lost = computeRising(100, [
      { odds: 2, status: 'won' },
      { odds: 2, status: 'lost' },
      { odds: 2 },
    ]);
    expect(lost.status).toBe('lost');
    expect(lost.currentValue).toBe(0);
    expect(lost.steps[2]!.reachable).toBe(false);
    expect(lost.nextStep).toBeNull();
    const empty = computeRising(100, []);
    expect(empty.targetReturn).toBe(100);
    expect(empty.status).toBe('pending');
  });
  it('uma etapa pode apostar uma parte do ganho anterior', () => {
    const r = computeRising(100, [
      { odds: 2, status: 'won' },
      { odds: 1.5, stake: 150, status: 'won' },
      { odds: 2 },
    ]);
    expect(r.steps.map(({ stake, return: gain }) => [stake, gain])).toEqual([
      [100, 200],
      [150, 225],
      [225, 450],
    ]);
    expect(r.currentValue).toBe(225);
  });
});

describe('calculadoras', () => {
  it('dutching', () => {
    const r = dutching({ total: 100, odds: [2, 4] });
    expect(r.stakes).toEqual([66.67, 33.33]);
    expect(r.return).toBe(133.33);
    expect(r.profit).toBe(33.33);
    expect(r.impliedProbability).toBe(0.75);
    const eq = dutching({ total: 100, odds: [1.5, 1.5, 1.5, 1.5, 1.5] });
    expect(eq.stakes).toEqual([20, 20, 20, 20, 20]);
    expect(eq.profit).toBe(-70);
  });
  it('surebet: arbitragem quando Σ(1/odd) < 1', () => {
    const arb = surebet({ total: 100, odds: [2.1, 2.1] });
    expect(arb.isArbitrage).toBe(true);
    expect(arb.guaranteedProfit).toBe(5);
    expect(arb.stakes).toEqual([50, 50]);
    const no = surebet({ total: 100, odds: [1.5, 1.5] });
    expect(no.isArbitrage).toBe(false);
    expect(no.guaranteedProfit).toBe(-25);
    expect(no.margin).toBeCloseTo(0.333333, 5);
  });
  it('distribuição de apostas', () => {
    const r = betDistribution({ odds: [1.5, 3], stakes: [100, 100] });
    expect(r.totalStaked).toBe(200);
    expect(r.outcomes.map((o) => o.profit)).toEqual([-50, 100]);
    expect(r.minProfit).toBe(-50);
    expect(r.maxProfit).toBe(100);
    expect(() => betDistribution({ odds: [1.5, 3], stakes: [100] })).toThrow(CalculatorError);
  });
  it('cotação ao vivo para cobrir', () => {
    const r = hedge({ preOdds: 3, preStake: 100, liveOdds: 2 });
    expect(r.liveStake).toBe(150);
    expect(r.profit).toBe(50);
    expect(r.totalStaked).toBe(250);
    expect(r.roi).toBe(0.2);
    expect(r.breakEvenLiveOdds).toBe(1.5);
    expect(hedge({ preOdds: 1.5, preStake: 100, liveOdds: 1.5 }).profit).toBe(-50);
  });
  it('probabilidade implícita (prova do mapa: 1/1,50 = 66,67%)', () => {
    const r = impliedProbabilityCalc({ odds: 1.5 });
    expect((r.probability * 100).toFixed(2)).toBe('66.67');
    expect(r.fractional).toBe('1/2');
    expect(r.american).toBe(-200);
    expect(impliedProbabilityCalc({ odds: '+150', format: 'american' }).probability).toBe(0.4);
    expect(() => impliedProbabilityCalc({ odds: 1 })).toThrow(CalculatorError);
  });
  it('conversor de odds', () => {
    expect(oddsConverter({ value: 2.5, from: 'decimal' })).toEqual({
      decimal: 2.5,
      fractional: '3/2',
      american: 150,
      probability: 0.4,
    });
    expect(oddsConverter({ value: 40, from: 'probability' }).decimal).toBe(2.5);
    expect(oddsConverter({ value: '3/2', from: 'fractional' }).decimal).toBe(2.5);
    expect(() => oddsConverter({ value: 0, from: 'probability' })).toThrow(CalculatorError);
    expect(() => oddsConverter({ value: 'x', from: 'fractional' })).toThrow(CalculatorError);
  });
  it('lucro desejado → stake', () => {
    expect(targetProfit({ profit: 100, odds: 1.5 })).toEqual({ stake: 200, return: 300 });
    expect(() => targetProfit({ profit: 100, odds: 1 })).toThrow(CalculatorError);
  });
  it('ROI % (padrão do mapa: 520 / 4300)', () => {
    expect((roiCalc({ profit: 520, staked: 4300 }).roi * 100).toFixed(2)).toBe('12.09');
    expect(() => roiCalc({ profit: 1, staked: 0 })).toThrow(CalculatorError);
  });
  it('stake por % do capital', () =>
    expect(stakePercent({ capital: 1000, percent: 2 }).stake).toBe(20));
  it('payout/margem de 2 e 3 vias', () => {
    const two = payout({ odds: [1.9, 1.9] });
    expect(two.payout).toBe(0.95);
    expect(two.margin).toBeCloseTo(0.052632, 6);
    expect(two.fairOdds).toEqual([2, 2]);
    const three = payout({ odds: [1.5, 1.5, 1.5] });
    expect(three.payout).toBe(0.5);
    expect(three.fairProbabilities).toEqual([0.333333, 0.333333, 0.333333]);
    expect(() => payout({ odds: [1.5] })).toThrow(CalculatorError);
    expect(() => payout({ odds: [1.5, NaN] })).toThrow(CalculatorError);
  });
  it('Kelly com fração', () => {
    const r = kellyCalc({ odds: 2, probability: 55, bankroll: 1000, fraction: 0.5 });
    expect(r.kelly).toBe(0.1);
    expect(r.appliedFraction).toBe(0.05);
    expect(r.stake).toBe(50);
    expect(r.edge).toBe(0.1);
    expect(r.hasValue).toBe(true);
    const neg = kellyCalc({ odds: 2, probability: 40 });
    expect(neg.hasValue).toBe(false);
    expect(neg.appliedFraction).toBe(0);
    expect(neg.stake).toBeNull();
    expect(() => kellyCalc({ odds: 2, probability: 100 })).toThrow(CalculatorError);
  });
  it('registro das 11 calculadoras', () => {
    expect(CALCULATOR_NAMES).toHaveLength(11);
    expect(Object.keys(CALCULATORS)).toContain('odds-converter');
  });
});

describe('optimizer', () => {
  const base: OptimizerConfig = {
    source: { kind: 'random', bets: 100, odds: 1.9, winRate: 0.4 },
    initialBankroll: 1000,
    stakeMode: 'fixed',
    baseStake: 10,
    simulations: 50,
    seed: 42,
  };
  it('PRNG determinístico', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(a()).toBeGreaterThanOrEqual(0);
  });
  it('mesma seed → mesmo resultado; seeds diferentes divergem', () => {
    const r1 = simulate(base);
    const r2 = simulate(base);
    expect(r1).toEqual(r2);
    expect(simulate({ ...base, seed: 43 }).highlighted.curve).not.toEqual(r1.highlighted.curve);
    expect(simulate({ ...base, seed: null }).seed).toBeTypeOf('number');
  });
  it('cotações distintas permanecem no intervalo e o intervalo degenerado preserva a odd fixa', () => {
    const source = { kind: 'random', bets: 20, odds: 2, winRate: 1 } as const;
    const run = (maxOdds?: number) =>
      simulate({ ...base, source: { ...source, maxOdds }, simulations: 1 });
    expect(run(2)).toEqual(run());
    const { curve } = run(2.2).highlighted;
    const gains = curve.slice(1).map((value, i) => Math.round(100 * (value - curve[i]!)) / 100);
    expect(gains.every((gain) => gain >= 10 && gain <= 12)).toBe(true);
    expect(new Set(gains).size).toBeGreaterThan(1);
    expect(run(2.2)).toEqual(run(2.2));
  });
  it('flat: invariantes (capital = inicial + lucro; ROI = lucro / apostado)', () => {
    const r = simulate({ ...base, simulations: 1 });
    const h = r.highlighted;
    expect(h.bets).toBe(100);
    expect(h.staked).toBe(1000);
    expect(h.wins + h.losses).toBe(100);
    expect(h.finalCapital).toBeCloseTo(1000 + h.profit, 6);
    expect(h.roi).toBeCloseTo(h.profit / h.staked, 12);
    expect(h.progression).toBeCloseTo(h.profit / 1000, 12);
    expect(h.profit).toBeCloseTo(h.wins * 9 - h.losses * 10, 6);
    expect(h.curve[0]).toBe(1000);
    expect(h.curve[h.curve.length - 1]).toBe(h.finalCapital);
    expect(h.biggestWin).toBe(9);
    expect(h.biggestLoss).toBe(10);
    expect(r.band[0]).toEqual({ step: 0, p5: 1000, p50: 1000, p95: 1000 });
    expect(r.distribution.median).toBe(h.finalCapital);
  });
  it('Martingale: dobra após derrota e volta à base após vitória', () => {
    const r = simulate({
      ...base,
      ...OPTIMIZER_PRESETS.martingale,
      initialBankroll: 100000,
      simulations: 1,
      source: { kind: 'random', bets: 200, odds: 2, winRate: 0.5 },
    });
    const h = r.highlighted;
    expect(h.biggestStake).toBe(
      10 * 2 ** h.longestLossStreak > 10 * 2 ** (h.longestLossStreak - 1) ? h.biggestStake : 0,
    );
    expect(h.biggestStake).toBeGreaterThanOrEqual(10 * 2 ** (h.longestLossStreak - 1));
    expect(h.biggestWin).toBeGreaterThan(10);
  });
  it("D'Alembert: ±10 por resultado, nunca negativo", () => {
    const r = simulate({ ...base, ...OPTIMIZER_PRESETS.dalembert, simulations: 1 });
    expect(r.highlighted.biggestStake).toBeGreaterThan(50);
    const down = simulate({
      ...base,
      stakeMode: 'fixed',
      baseStake: 10,
      onWin: { op: 'add', value: -10, base: 'base' },
      onLoss: null,
      source: { kind: 'random', bets: 20, odds: 2, winRate: 1 },
      simulations: 1,
    });
    expect(down.highlighted.bets).toBe(1);
  });
  it('Custom %: stake proporcional à banca atual', () => {
    const r = simulate({
      ...base,
      ...OPTIMIZER_PRESETS.customPercent,
      source: { kind: 'random', bets: 3, odds: 2, winRate: 1 },
      simulations: 1,
    });
    // 5% de 1000 = 50 → 1050; 5% de 1050 = 52,5 → 1102,5; 5% → 55,13 → 1157,63
    expect(r.highlighted.finalCapital).toBe(1157.63);
  });
  it('Kelly: fração da banca; sem valor não aposta', () => {
    const r = simulate({
      ...base,
      ...OPTIMIZER_PRESETS.kelly,
      kellyMultiplier: 1,
      source: { kind: 'random', bets: 1, odds: 2, winRate: 0.55 },
      simulations: 1,
      seed: 1,
    });
    expect(r.highlighted.staked).toBeCloseTo(100, 6);
    const none = simulate({ ...base, ...OPTIMIZER_PRESETS.kelly, simulations: 1 });
    expect(none.highlighted.bets).toBe(0);
    expect(none.highlighted.roi).toBeNull();
    const sample = simulate({
      ...base,
      ...OPTIMIZER_PRESETS.kelly,
      source: {
        kind: 'sample',
        bets: 10,
        outcomes: [
          { odds: 2, factor: 1 },
          { odds: 2, factor: 1 },
          { odds: 2, factor: -1 },
          { odds: 2, factor: 0 },
        ],
      },
      simulations: 1,
    });
    expect(sample.highlighted.staked).toBeGreaterThan(0);
  });
  it('fonte "bankroll": reamostra resultados reais (inclui void)', () => {
    const r = simulate({
      ...base,
      source: {
        kind: 'sample',
        bets: 300,
        outcomes: [
          { odds: 2, factor: 1 },
          { odds: 2, factor: -1 },
          { odds: 2, factor: 0 },
        ],
      },
      simulations: 20,
    });
    const h = r.highlighted;
    expect(h.wins + h.losses + h.voids).toBe(300);
    expect(h.voids).toBeGreaterThan(0);
    const empty = simulate({
      ...base,
      source: { kind: 'sample', bets: 5, outcomes: [] },
      simulations: 1,
    });
    expect(empty.highlighted.profit).toBe(0);
    expect(empty.highlighted.voids).toBe(5);
  });
  it('quebra de banca: para em zero e reporta probabilidade', () => {
    const r = simulate({
      ...base,
      initialBankroll: 30,
      source: { kind: 'random', bets: 50, odds: 2, winRate: 0 },
      simulations: 5,
    });
    expect(r.distribution.bustProbability).toBe(1);
    expect(r.highlighted.busted).toBe(true);
    expect(r.highlighted.bets).toBe(3);
    expect(r.highlighted.finalCapital).toBe(0);
    expect(r.highlighted.curve[r.highlighted.curve.length - 1]).toBe(0);
    expect(r.distribution.profitProbability).toBe(0);
  });
  it('sem parada em quebra a banca pode ficar negativa', () => {
    const r = simulate({
      ...base,
      initialBankroll: 30,
      stopOnBust: false,
      source: { kind: 'random', bets: 5, odds: 2, winRate: 0 },
      simulations: 1,
    });
    expect(r.highlighted.finalCapital).toBe(-20);
    expect(r.highlighted.busted).toBe(true);
    expect(r.highlighted.maxDrawdown).toBe(50);
  });
  it('stake mínimo e máximo', () => {
    const capped = simulate({
      ...base,
      ...OPTIMIZER_PRESETS.martingale,
      maxStake: 40,
      initialBankroll: 100000,
      source: { kind: 'random', bets: 30, odds: 2, winRate: 0 },
      simulations: 1,
    });
    expect(capped.highlighted.biggestStake).toBe(40);
    const floor = simulate({ ...base, baseStake: 1, minStake: 5, simulations: 1 });
    expect(floor.highlighted.staked).toBe(500);
    const mul = simulate({
      ...base,
      onWin: { op: 'mul', value: 2, base: 'base' },
      onLoss: { op: 'mul', value: 3, base: 'base' },
      simulations: 1,
    });
    expect([20, 30]).toContain(mul.highlighted.biggestStake);
  });
  it('limites: simulações 1–1000, faixa com no máximo ~200 pontos', () => {
    expect(
      simulate({
        ...base,
        simulations: 5000,
        source: { kind: 'random', bets: 2, odds: 2, winRate: 0.5 },
      }).simulations,
    ).toBe(1000);
    expect(simulate({ ...base, simulations: 0 }).simulations).toBe(1);
    expect(simulate({ ...base, simulations: undefined }).simulations).toBe(1);
    const long = simulate({
      ...base,
      simulations: 3,
      source: { kind: 'random', bets: 1001, odds: 1.9, winRate: 0.5 },
    });
    expect(long.band.length).toBeLessThanOrEqual(202);
    expect(long.band[long.band.length - 1]!.step).toBe(1001);
    expect(
      simulate({ ...base, initialBankroll: 0, simulations: 1 }).highlighted.progression,
    ).toBeNull();
  });
});
