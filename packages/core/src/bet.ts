import { Decimal, toNum } from './num.js';
import type { BetOutcome, BetStatus, CalcBet, EvaluatedBet, Selection } from './types.js';

/** Ganho potencial = stake × odd. */
export function potentialReturn(stake: number, odds: number): number {
  return toNum(new Decimal(stake).mul(odds));
}

/** Lucro potencial = stake × odd − stake (aposta grátis: o stake não volta, mas também não foi pago). */
export function potentialProfit(stake: number, odds: number): number {
  return toNum(new Decimal(stake).mul(new Decimal(odds).minus(1)));
}

/** Probabilidade implícita = 1 / odd (fração 0–1). */
export function impliedProbability(odds: number): number {
  return 1 / odds;
}

/** EV% = probabilidade × odd − 1 (probabilidade em fração 0–1). */
export function expectedValue(probability: number, odds: number): number {
  return toNum(new Decimal(probability).mul(odds).minus(1));
}

/** Lucro esperado = stake × EV%. */
export function expectedProfit(stake: number, probability: number, odds: number): number {
  return toNum(new Decimal(stake).mul(new Decimal(probability).mul(odds).minus(1)));
}

/** Kelly = (b×p − q) / b, com b = odd − 1. Devolve a fração da banca (pode ser negativa: não apostar). */
export function kellyFraction(probability: number, odds: number): number {
  const b = odds - 1;
  if (b <= 0) return 0;
  return (b * probability - (1 - probability)) / b;
}

/** CLV de uma aposta = odd / odd_fechamento − 1. */
export function closingLineValue(odds: number, closingOdds: number): number {
  return toNum(new Decimal(odds).div(closingOdds).minus(1));
}

/**
 * Fator de retorno de uma seleção: quanto cada unidade apostada devolve.
 * ganha → odd; perdida → 0; reembolsada/cancelada → 1;
 * meio ganha → (odd+1)/2; meio perdida → 0,5.
 * Pendente devolve null.
 */
export function selectionFactor(sel: Pick<Selection, 'odds' | 'status'>): Decimal | null {
  switch (sel.status) {
    case 'won':
      return new Decimal(sel.odds);
    case 'lost':
      return new Decimal(0);
    case 'void':
    case 'cancelled':
      return new Decimal(1);
    case 'half_won':
      return new Decimal(sel.odds).plus(1).div(2);
    case 'half_lost':
      return new Decimal(0.5);
    default:
      return null;
  }
}

/** Odd de uma múltipla = Π odds das seleções; seleção void vira odd 1. */
export function multipleOdds(selections: Pick<Selection, 'odds' | 'status'>[]): number {
  let p = new Decimal(1);
  for (const s of selections) p = p.mul(s.status === 'void' ? 1 : s.odds);
  return toNum(p);
}

/**
 * Fator de retorno combinado (Π fatores). null se alguma seleção está pendente
 * e nenhuma está perdida (uma perdida já define o resultado: 0).
 */
export function combinedFactor(selections: Pick<Selection, 'odds' | 'status'>[]): Decimal | null {
  let p = new Decimal(1);
  let pending = false;
  for (const s of selections) {
    const f = selectionFactor(s);
    if (f === null) {
      pending = true;
      continue;
    }
    if (f.isZero()) return f;
    p = p.mul(f);
  }
  return pending ? null : p;
}

/** Status derivado de uma múltipla a partir das seleções. */
export function deriveMultipleStatus(
  selections: Pick<Selection, 'odds' | 'status'>[],
): Exclude<BetStatus, 'cashout'> {
  if (selections.length === 0) return 'pending';
  if (selections.some((s) => s.status === 'lost')) return 'lost';
  if (selections.some((s) => s.status === 'pending')) return 'pending';
  if (selections.every((s) => s.status === 'cancelled')) return 'cancelled';
  const active = selections.filter((s) => s.status !== 'void' && s.status !== 'cancelled');
  if (active.length === 0) return 'void';
  if (active.every((s) => s.status === 'won')) return 'won';
  const factor = combinedFactor(selections)!;
  return factor.gt(1) ? 'half_won' : factor.lt(1) ? 'half_lost' : 'void';
}

/** Combinações de k elementos de [0..n). */
export function combinations(n: number, k: number): number[][] {
  const out: number[][] = [];
  if (k <= 0 || k > n) return out;
  const idx = Array.from({ length: k }, (_, i) => i);
  for (;;) {
    out.push([...idx]);
    let i = k - 1;
    while (i >= 0 && idx[i] === n - k + i) i--;
    if (i < 0) break;
    idx[i]!++;
    for (let j = i + 1; j < k; j++) idx[j] = idx[j - 1]! + 1;
  }
  return out;
}

export interface SystemPreset {
  id: string;
  label: string;
  selections: number;
  sizes: number[];
}

/** Sistemas nomeados. Além destes, qualquer "k/n" é aceito via systemSizes = [k]. */
export const SYSTEM_PRESETS: readonly SystemPreset[] = [
  { id: 'trixie', label: 'Trixie', selections: 3, sizes: [2, 3] },
  { id: 'patent', label: 'Patent', selections: 3, sizes: [1, 2, 3] },
  { id: 'yankee', label: 'Yankee', selections: 4, sizes: [2, 3, 4] },
  { id: 'lucky15', label: 'Lucky 15', selections: 4, sizes: [1, 2, 3, 4] },
  { id: 'canadian', label: 'Canadian', selections: 5, sizes: [2, 3, 4, 5] },
  { id: 'lucky31', label: 'Lucky 31', selections: 5, sizes: [1, 2, 3, 4, 5] },
  { id: 'heinz', label: 'Heinz', selections: 6, sizes: [2, 3, 4, 5, 6] },
  { id: 'lucky63', label: 'Lucky 63', selections: 6, sizes: [1, 2, 3, 4, 5, 6] },
];

/** Opções de sistema disponíveis para n seleções: todos os k/n (1 ≤ k < n) + presets nomeados. */
export function systemOptions(n: number): { id: string; label: string; sizes: number[] }[] {
  const out: { id: string; label: string; sizes: number[] }[] = [];
  for (let k = 1; k < n; k++) out.push({ id: `${k}/${n}`, label: `${k}/${n}`, sizes: [k] });
  for (const p of SYSTEM_PRESETS) if (p.selections === n) out.push(p);
  return out;
}

export interface SystemCombination {
  /** Índices das seleções na combinação. */
  indexes: number[];
  stake: number;
  odds: number;
  /** Retorno da combinação; null se pendente. */
  return: number | null;
  profit: number | null;
  status: Exclude<BetStatus, 'cashout'>;
}

export interface SystemResult {
  combinations: SystemCombination[];
  stakePerCombination: number;
  /** Retorno máximo se todas as seleções ganharem. */
  maxReturn: number;
  /** Soma dos lucros; null enquanto houver combinação pendente. */
  profit: number | null;
  settled: boolean;
}

/** Gera as combinações de um sistema e calcula o resultado de cada uma. O stake total é dividido igualmente. */
export function evaluateSystem(
  selections: Pick<Selection, 'odds' | 'status'>[],
  sizes: number[],
  totalStake: number,
): SystemResult {
  const combos = sizes.flatMap((k) => combinations(selections.length, k));
  const count = combos.length;
  const unit = count > 0 ? new Decimal(totalStake).div(count) : new Decimal(0);
  let profit = new Decimal(0);
  let maxReturn = new Decimal(0);
  let settled = count > 0;
  const result: SystemCombination[] = combos.map((indexes) => {
    const sels = indexes.map((i) => selections[i]!);
    const odds = sels.reduce((p, s) => p.mul(s.odds), new Decimal(1));
    maxReturn = maxReturn.plus(unit.mul(odds));
    const factor = combinedFactor(sels);
    if (factor === null) {
      settled = false;
      return {
        indexes,
        stake: toNum(unit),
        odds: toNum(odds),
        return: null,
        profit: null,
        status: 'pending',
      };
    }
    const ret = unit.mul(factor);
    profit = profit.plus(ret.minus(unit));
    return {
      indexes,
      stake: toNum(unit),
      odds: toNum(odds),
      return: toNum(ret),
      profit: toNum(ret.minus(unit)),
      status: deriveMultipleStatus(sels),
    };
  });
  return {
    combinations: result,
    stakePerCombination: toNum(unit),
    maxReturn: toNum(maxReturn),
    profit: settled ? toNum(profit) : null,
    settled,
  };
}

function applyModifiers(raw: Decimal, bet: CalcBet): Decimal {
  let p = raw;
  if (bet.freeBet && p.lt(0)) p = new Decimal(0);
  const c = bet.commission ?? 0;
  const a = bet.adjustments;
  const basis = a?.commissionBasis;
  if (p.gt(0) && (a?.commissionAmount != null || basis)) {
    if (bet.status === 'won' || bet.status === 'cashout') {
      const base =
        basis === 'stake'
          ? new Decimal(betExposure(bet))
          : basis === 'return'
            ? p.plus(betExposure(bet))
            : p;
      p = p.minus(a?.commissionAmount ?? base.mul(c).div(100));
    }
  } else if (c > 0 && p.gt(0)) {
    p = p.mul(new Decimal(1).minus(new Decimal(c).div(100)));
  }
  if (a?.winBonus && bet.status === 'won') p = p.plus(a.winBonus);
  return p;
}

export function betExposure(bet: Pick<CalcBet, 'adjustments' | 'stake' | 'odds'>): number {
  return bet.adjustments?.side === 'lay' ? potentialProfit(bet.stake, bet.odds) : bet.stake;
}

export function betPotential(
  bet: Pick<CalcBet, 'adjustments' | 'stake' | 'odds' | 'type' | 'systemSizes' | 'selections'>,
) {
  if (bet.type === 'system' && bet.selections?.length && bet.systemSizes?.length) {
    const gross = evaluateSystem(bet.selections, bet.systemSizes, bet.stake).maxReturn;
    return { profit: toNum(new Decimal(gross).minus(bet.stake)), gross };
  }
  const profit =
    (bet.adjustments?.side === 'lay' ? bet.stake : potentialProfit(bet.stake, bet.odds)) +
    (bet.adjustments?.winBonus ?? 0);
  return { profit, gross: toNum(new Decimal(bet.stake).plus(profit)) };
}

/**
 * Lucro líquido de uma aposta. Pendente devolve 0 (pendentes ficam fora de todo agregado).
 *
 * - Ganha: stake×(odd−1) · Perdida: −stake · Void: 0
 * - Meio ganha: stake/2×(odd−1) · Meio perdida: −stake/2
 * - Cashout: valor_cashout − stake (aposta grátis: valor_cashout)
 * - Aposta grátis: perda = 0
 * - Comissão: lucro positivo × (1 − comissão%)
 * - Múltipla com seleções liquidadas: stake × (Π fatores − 1)
 * - Sistema: soma dos lucros das combinações
 */
export function betProfit(bet: CalcBet): number {
  if (bet.status === 'pending' || bet.status === 'cancelled') return 0;
  const stake = new Decimal(bet.stake);
  if (bet.status === 'cashout') {
    const value = new Decimal(bet.cashoutValue ?? 0);
    return toNum(applyModifiers(bet.freeBet ? value : value.minus(betExposure(bet)), bet));
  }
  const sels = bet.selections ?? [];
  if (bet.type === 'system' && sels.length > 0 && bet.systemSizes?.length) {
    const sys = evaluateSystem(sels, bet.systemSizes, bet.stake);
    if (sys.profit !== null) return toNum(applyModifiers(new Decimal(sys.profit), bet));
  }
  if (bet.type === 'multiple' && sels.length > 0) {
    const factor = combinedFactor(sels);
    if (factor !== null) return toNum(applyModifiers(stake.mul(factor.minus(1)), bet));
  }
  const odds = new Decimal(
    bet.type === 'multiple' && sels.length > 0 ? multipleOdds(sels) : bet.odds,
  );
  let raw: Decimal;
  const loss = new Decimal(betExposure(bet));
  const gain = bet.adjustments?.side === 'lay' ? stake : stake.mul(odds.minus(1));
  const eachWay = bet.adjustments?.eachWayReturn;
  const winBonus = bet.adjustments?.winBonus ?? 0;
  switch (bet.status) {
    case 'won':
      raw =
        bet.type === 'single' && bet.adjustments?.side !== 'lay' && eachWay != null && winBonus <= 0
          ? new Decimal(eachWay).minus(stake)
          : gain;
      break;
    case 'lost':
      raw = loss.neg();
      break;
    case 'half_won':
      raw = gain.div(2);
      break;
    case 'half_lost':
      raw = loss.div(2).neg();
      break;
    default:
      raw = new Decimal(0);
  }
  return toNum(applyModifiers(raw, bet));
}

/** Comissão monetária observada: diferença entre o lucro bruto e o líquido. */
export function betCommission(bet: CalcBet, profit = betProfit(bet)): number {
  return bet.commission || bet.adjustments?.commissionAmount
    ? toNum(
        new Decimal(
          betProfit({
            ...bet,
            commission: 0,
            adjustments: bet.adjustments
              ? { ...bet.adjustments, commissionAmount: undefined }
              : null,
          }),
        ).minus(profit),
      )
    : 0;
}

/** Lucro comparável na cotação de fechamento, mantendo a comissão efetivamente paga. */
export function profitAtClosing(bet: CalcBet, profit = betProfit(bet)): number {
  if (!bet.closingOdds || bet.closingOdds <= 1) return profit;
  const closing = betProfit({
    ...bet,
    odds: bet.closingOdds,
    commission: 0,
    adjustments: bet.adjustments ? { ...bet.adjustments, commissionAmount: undefined } : null,
  });
  return toNum(new Decimal(closing).minus(betCommission(bet, profit)));
}

/**
 * Classifica o resultado da aposta. Cashout é separado pelo sinal do lucro;
 * sistemas liquidados são classificados pelo sinal do lucro total.
 */
export function betOutcome(bet: CalcBet, profit: number = betProfit(bet)): BetOutcome {
  switch (bet.status) {
    case 'pending':
      return 'pending';
    case 'cancelled':
      return 'cancelled';
    case 'cashout':
      return profit > 0 ? 'cashout_pos' : profit < 0 ? 'cashout_neg' : 'cashout_even';
    case 'void':
      return 'void';
    case 'half_won':
      return 'half_win';
    case 'half_lost':
      return 'half_loss';
    default:
      break;
  }
  if (bet.type === 'system' && bet.selections?.length && bet.systemSizes?.length) {
    const gross = evaluateSystem(bet.selections, bet.systemSizes, bet.stake).profit;
    if (gross !== null) return gross > 0 ? 'win' : gross < 0 ? 'loss' : 'void';
  }
  return bet.status === 'won' ? 'win' : 'loss';
}

/** Avalia uma aposta (lucro + resultado). */
export function evaluateBet<B extends CalcBet>(bet: B): EvaluatedBet<B> {
  const profit = betProfit(bet);
  return { bet, profit, outcome: betOutcome(bet, profit) };
}

export function evaluateBets<B extends CalcBet>(bets: readonly B[]): EvaluatedBet<B>[] {
  return bets.map(evaluateBet);
}

/** Peso da aposta como vitória/derrota na taxa de acerto. */
export function outcomeWeights(outcome: BetOutcome): { win: number; loss: number } {
  switch (outcome) {
    case 'win':
    case 'cashout_pos':
      return { win: 1, loss: 0 };
    case 'loss':
    case 'cashout_neg':
      return { win: 0, loss: 1 };
    case 'half_win':
      return { win: 0.5, loss: 0 };
    case 'half_loss':
      return { win: 0, loss: 0.5 };
    default:
      return { win: 0, loss: 0 };
  }
}
