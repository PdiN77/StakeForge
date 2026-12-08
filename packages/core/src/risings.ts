import { Decimal, toNum } from './num.js';

export type RisingStepStatus = 'pending' | 'won' | 'lost';

export interface RisingStepInput {
  odds: number;
  stake?: number;
  status?: RisingStepStatus;
}

export interface RisingStep {
  step: number;
  odds: number;
  /** Valor do passo; por padrão, usa o retorno do passo anterior. */
  stake: number;
  /** Retorno do passo = valor × odd. */
  return: number;
  /** Lucro acumulado em relação ao valor inicial se o passo for ganho. */
  profit: number;
  status: RisingStepStatus;
  /** false quando um passo anterior foi perdido. */
  reachable: boolean;
}

export interface RisingResult {
  steps: RisingStep[];
  initialStake: number;
  /** Retorno final se todos os passos forem ganhos. */
  targetReturn: number;
  /** Valor atual em jogo: retorno do último passo ganho, 0 se perdeu. */
  currentValue: number;
  status: 'pending' | 'won' | 'lost';
  /** Índice (1-based) do próximo passo a jogar; null se terminou. */
  nextStep: number | null;
}

/** Cotação constante para atingir o retorno pretendido, sem arredondar etapas intermediárias. */
export function oddsForRisingTarget(
  initialStake: number,
  target: number,
  steps: number,
): number | null {
  if (
    !Number.isFinite(initialStake) ||
    initialStake <= 0 ||
    !Number.isFinite(target) ||
    target <= initialStake ||
    !Number.isSafeInteger(steps) ||
    steps < 1
  )
    return null;
  const odds = Math.exp((Math.log(target) - Math.log(initialStake)) / steps);
  return Number.isFinite(odds) && odds > 1 ? odds : null;
}

/** A simulação leva o ganho de cada etapa em centavos para o valor da próxima. */
export function planRisingTarget(initialStake: number, odds: number, count: number) {
  let stake = new Decimal(initialStake);
  const savedOdds = new Decimal(odds).toDecimalPlaces(2).toNumber();
  const simulation: RisingStepInput[] = [];
  const saved: RisingStepInput[] = [];
  for (let i = 0; i < count; i++) {
    const value = i === 0 ? {} : { stake: stake.toNumber() };
    simulation.push({ ...value, odds });
    saved.push({ ...value, odds: savedOdds > 1 ? savedOdds : odds });
    stake = stake.mul(odds).toDecimalPlaces(2);
  }
  return { simulation, saved };
}

/**
 * Progressão (valores progressivos): o valor do passo n+1 é o retorno do passo n.
 * valor(1) = inicial; retorno(n) = valor(n) × odd(n); valor(n+1) = retorno(n).
 */
export function computeRising(
  initialStake: number,
  inputs: readonly RisingStepInput[],
): RisingResult {
  let stake = new Decimal(initialStake);
  let broken = false;
  let current = new Decimal(initialStake);
  let nextStep: number | null = null;
  const steps: RisingStep[] = inputs.map((s, i) => {
    if (i > 0 && s.stake != null) stake = new Decimal(s.stake);
    const status = s.status ?? 'pending';
    const ret = stake.mul(s.odds);
    const row: RisingStep = {
      step: i + 1,
      odds: s.odds,
      stake: toNum(stake),
      return: toNum(ret),
      profit: toNum(ret.minus(initialStake)),
      status,
      reachable: !broken,
    };
    if (!broken) {
      if (status === 'won') current = ret;
      else if (status === 'lost') {
        broken = true;
        current = new Decimal(0);
      } else if (nextStep === null) nextStep = i + 1;
    }
    stake = ret;
    return row;
  });
  const allWon = steps.length > 0 && steps.every((s) => s.status === 'won');
  return {
    steps,
    initialStake,
    targetReturn: steps.length ? steps[steps.length - 1]!.return : initialStake,
    currentValue: toNum(current),
    status: broken ? 'lost' : allWon ? 'won' : 'pending',
    nextStep: broken ? null : nextStep,
  };
}

/** Exemplo embutido, com números consistentes (cada valor é o retorno do passo anterior). */
export const RISING_EXAMPLE = {
  initialStake: 100,
  steps: [{ odds: 1.52 }, { odds: 1.6 }, { odds: 1.45 }, { odds: 1.51 }, { odds: 1.51 }],
} as const;
