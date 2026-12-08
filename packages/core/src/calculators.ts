import { kellyFraction } from './bet.js';
import { clean } from './num.js';
import { decimalToAmerican, decimalToFractional, toDecimalOdds, type OddsFormat } from './odds.js';

const r2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export class CalculatorError extends Error {}

function assertOdds(odds: number[], min = 1): void {
  if (odds.length < min) throw new CalculatorError(`Informe ao menos ${min} cotação(ões).`);
  for (const o of odds) {
    if (!Number.isFinite(o) || o <= 1)
      throw new CalculatorError('Cada cotação deve ser maior que 1.');
  }
}

/** Dutching: divide o valor total para lucro igual em qualquer resultado. stake_i = total × (1/odd_i) / Σ(1/odd). */
export function dutching(input: { total: number; odds: number[] }) {
  assertOdds(input.odds, 2);
  const inv = input.odds.map((o) => 1 / o);
  const sumInv = inv.reduce((a, b) => a + b, 0);
  const stakes = inv.map((v) => r2((input.total * v) / sumInv));
  const payout = input.total / sumInv;
  return {
    stakes,
    return: r2(payout),
    profit: r2(payout - input.total),
    roi: clean(payout / input.total - 1),
    impliedProbability: clean(sumInv),
  };
}

/** Surebet: há arbitragem quando Σ(1/odd) < 1. Devolve stakes para lucro garantido igual. */
export function surebet(input: { total: number; odds: number[] }) {
  const d = dutching(input);
  return {
    isArbitrage: d.impliedProbability < 1,
    margin: clean(d.impliedProbability - 1),
    stakes: d.stakes,
    guaranteedReturn: d.return,
    guaranteedProfit: d.profit,
    roi: d.roi,
  };
}

/** Distribuição de apostas: retorno e lucro de cada resultado, dados odds e valores. */
export function betDistribution(input: { odds: number[]; stakes: number[] }) {
  assertOdds(input.odds, 2);
  if (input.stakes.length !== input.odds.length) {
    throw new CalculatorError('Informe um valor para cada cotação.');
  }
  const total = input.stakes.reduce((a, b) => a + b, 0);
  const outcomes = input.odds.map((o, i) => {
    const ret = input.stakes[i]! * o;
    return { odds: o, stake: input.stakes[i]!, return: r2(ret), profit: r2(ret - total) };
  });
  const profits = outcomes.map((o) => o.profit);
  return {
    totalStaked: r2(total),
    outcomes,
    minProfit: Math.min(...profits),
    maxProfit: Math.max(...profits),
  };
}

/** Cotação ao vivo para cobrir (hedge): valor ao vivo que iguala o resultado nos dois cenários. */
export function hedge(input: { preOdds: number; preStake: number; liveOdds: number }) {
  assertOdds([input.preOdds, input.liveOdds]);
  const liveStake = (input.preStake * input.preOdds) / input.liveOdds;
  const total = input.preStake + liveStake;
  const ret = input.preStake * input.preOdds;
  return {
    liveStake: r2(liveStake),
    totalStaked: r2(total),
    return: r2(ret),
    profit: r2(ret - total),
    roi: clean(ret / total - 1),
    /** Cotação ao vivo mínima para travar lucro. */
    breakEvenLiveOdds: clean(input.preOdds / (input.preOdds - 1)),
  };
}

/** Probabilidade implícita = 1/odd, com conversão entre formatos. */
export function impliedProbabilityCalc(input: { odds: number | string; format?: OddsFormat }) {
  const decimal = toDecimalOdds(input.odds, input.format ?? 'decimal');
  if (decimal === null || decimal <= 1) throw new CalculatorError('Cotação inválida.');
  return {
    probability: clean(1 / decimal),
    decimal: clean(decimal),
    fractional: decimalToFractional(decimal),
    american: decimalToAmerican(decimal),
  };
}

/** Conversor de odds: de um formato ou de uma probabilidade (%) para todos os formatos. */
export function oddsConverter(input: { value: number | string; from: OddsFormat | 'probability' }) {
  let decimal: number | null;
  if (input.from === 'probability') {
    const p = Number(input.value);
    decimal = p > 0 && p < 100 ? 100 / p : null;
  } else {
    decimal = toDecimalOdds(input.value, input.from);
  }
  if (decimal === null || decimal <= 1) throw new CalculatorError('Valor inválido.');
  return {
    decimal: clean(decimal),
    fractional: decimalToFractional(decimal),
    american: decimalToAmerican(decimal),
    probability: clean(1 / decimal),
  };
}

/** Lucro desejado → stake = lucro / (odd − 1). */
export function targetProfit(input: { profit: number; odds: number }) {
  assertOdds([input.odds]);
  const stake = input.profit / (input.odds - 1);
  return { stake: r2(stake), return: r2(stake * input.odds) };
}

/** ROI % = lucro / valor total apostado. */
export function roiCalc(input: { profit: number; staked: number }) {
  if (!(input.staked > 0)) throw new CalculatorError('O valor apostado deve ser maior que zero.');
  return { roi: clean(input.profit / input.staked) };
}

/** Stake por % do capital = capital × % / 100. */
export function stakePercent(input: { capital: number; percent: number }) {
  return { stake: r2((input.capital * input.percent) / 100) };
}

/** Payout (RTP) = 1 / Σ(1/odd); margem da casa = Σ(1/odd) − 1. Mercado de 2 ou 3 vias. */
export function payout(input: { odds: number[] }) {
  assertOdds(input.odds, 2);
  const inv = input.odds.map((o) => 1 / o);
  const sumInv = inv.reduce((a, b) => a + b, 0);
  return {
    payout: clean(1 / sumInv),
    margin: clean(sumInv - 1),
    /** Probabilidades justas (sem margem) de cada resultado. */
    fairProbabilities: inv.map((v) => clean(v / sumInv)),
    fairOdds: inv.map((v) => clean(sumInv / v)),
  };
}

/** Kelly = (b×p − q)/b, com fração configurável. */
export function kellyCalc(input: {
  odds: number;
  probability: number;
  bankroll?: number;
  fraction?: number;
}) {
  assertOdds([input.odds]);
  if (!(input.probability > 0 && input.probability < 100)) {
    throw new CalculatorError('A probabilidade deve estar entre 0 e 100.');
  }
  const p = input.probability / 100;
  const full = kellyFraction(p, input.odds);
  const fraction = input.fraction ?? 1;
  const applied = Math.max(0, full) * fraction;
  return {
    kelly: clean(full),
    appliedFraction: clean(applied),
    stake: input.bankroll != null ? r2(input.bankroll * applied) : null,
    edge: clean(p * input.odds - 1),
    hasValue: full > 0,
  };
}

export const CALCULATORS = {
  dutching,
  surebet,
  'bet-distribution': betDistribution,
  hedge,
  'implied-probability': impliedProbabilityCalc,
  'target-profit': targetProfit,
  roi: roiCalc,
  'stake-percent': stakePercent,
  payout,
  kelly: kellyCalc,
  'odds-converter': oddsConverter,
} as const;

export type CalculatorName = keyof typeof CALCULATORS;
export const CALCULATOR_NAMES = Object.keys(CALCULATORS) as CalculatorName[];
