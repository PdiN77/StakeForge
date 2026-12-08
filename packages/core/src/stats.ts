import {
  betCommission,
  betExposure,
  betPotential,
  closingLineValue,
  evaluateBets,
  outcomeWeights,
  profitAtClosing,
} from './bet.js';
import { Sum, ratio } from './num.js';
import { timeWeightedReturn, xirr, type CashFlow, type TwrEvent } from './returns.js';
import {
  isSettledOutcome,
  type BetOutcome,
  type CalcBet,
  type EvaluatedBet,
  type Transaction,
} from './types.js';

const DAY = 86_400_000;

export interface StatsOptions {
  initialBankroll?: number;
  transactions?: Transaction[];
  /** Data de início do bankroll (para a TIR). Padrão: data da primeira aposta. */
  startDate?: string | null;
  /** Se true, void/cashout neutro interrompe sequências. Padrão: false. */
  voidBreaksStreak?: boolean;
  /** Fuso para contar dias de calendário em "apostas por dia". Padrão: UTC. */
  timeZone?: string;
}

export interface Stats {
  /** Total de apostas, incluindo pendentes. */
  betCount: number;
  settledCount: number;
  pendingCount: number;
  /** Contagem por resultado. A soma é sempre igual a betCount. */
  byOutcome: Record<BetOutcome, number>;
  wins: number;
  losses: number;
  /** Taxa de acerto única (fração 0–1); null sem vitórias nem derrotas. */
  hitRate: number | null;
  totalStaked: number;
  averageStake: number | null;
  profit: number;
  grossProfit: number;
  grossLoss: number;
  roi: number | null;
  progression: number | null;
  currentCapital: number;
  openStake: number;
  /** Retorno e lucro das pendentes caso todas ganhem. */
  pendingReturn: number;
  pendingProfit: number;
  /** Maior odd entre as apostas ganhas; null sem vitórias. */
  biggestWonOdds: number | null;
  deposits: number;
  withdrawals: number;
  profitFactor: number | null;
  stakeToProfitRatio: number | null;
  averageOdds: number | null;
  averageSelectionOdds: number | null;
  weightedAverageOdds: number | null;
  averageProfit: number | null;
  biggestWin: number;
  biggestLoss: number;
  biggestStake: number;
  betsPerDay: number | null;
  longestWinStreak: number;
  longestLossStreak: number;
  maxDrawdown: number;
  maxDrawdownPct: number | null;
  twr: number | null;
  /** TIR anualizada (XIRR); null quando não converge ou não se aplica. */
  irr: number | null;
  clv: number | null;
  clvWeighted: number | null;
  clvCount: number;
  clvAbove: number;
  clvBelow: number;
  commissions: number;
  closingProfit: number;
  closingRoi: number | null;
  expectedProfit: number;
  firstBetAt: string | null;
  lastBetAt: string | null;
}

function emptyOutcomes(): Record<BetOutcome, number> {
  return {
    pending: 0,
    win: 0,
    loss: 0,
    half_win: 0,
    half_loss: 0,
    void: 0,
    cashout_pos: 0,
    cashout_neg: 0,
    cashout_even: 0,
    cancelled: 0,
  };
}

function time(iso: string): number {
  return new Date(iso).getTime();
}

function dayKey(ms: number, fmt: Intl.DateTimeFormat | null): string {
  if (!fmt) return new Date(ms).toISOString().slice(0, 10);
  return fmt.format(ms);
}

/** Ordena cronologicamente pela data da aposta (estável). */
export function sortChronologically<B extends CalcBet>(
  bets: readonly EvaluatedBet<B>[],
): EvaluatedBet<B>[] {
  return bets
    .map((b, i) => ({ b, i, t: time(b.bet.placedAt) }))
    .sort((x, y) => x.t - y.t || x.i - y.i)
    .map((x) => x.b);
}

/** Maiores sequências de vitórias e derrotas, em ordem cronológica. */
export function streaks(
  outcomes: readonly BetOutcome[],
  voidBreaksStreak = false,
): { win: number; loss: number } {
  let win = 0;
  let loss = 0;
  let curWin = 0;
  let curLoss = 0;
  for (const o of outcomes) {
    if (!isSettledOutcome(o)) continue;
    const w = outcomeWeights(o);
    if (w.win > 0) {
      curWin++;
      curLoss = 0;
    } else if (w.loss > 0) {
      curLoss++;
      curWin = 0;
    } else if (voidBreaksStreak) {
      curWin = 0;
      curLoss = 0;
    }
    if (curWin > win) win = curWin;
    if (curLoss > loss) loss = curLoss;
  }
  return { win, loss };
}

/**
 * Maior drawdown: maior queda pico→vale da curva de capital.
 * `values` é a curva de capital; a % é relativa ao pico.
 */
export function maxDrawdown(values: readonly number[]): { value: number; pct: number | null } {
  let peak = -Infinity;
  let best = 0;
  let pct: number | null = null;
  for (const v of values) {
    if (v > peak) peak = v;
    const drop = peak - v;
    if (drop > best) {
      best = drop;
      pct = peak > 0 ? drop / peak : null;
    }
  }
  return { value: Math.round(best * 1e6) / 1e6, pct };
}

export interface EquityPoint {
  date: string;
  /** Lucro acumulado. */
  profit: number;
  /** Capital = banca inicial + fluxos + lucro acumulado. */
  capital: number;
  /** Nº de apostas liquidadas até o ponto. */
  bets: number;
}

/**
 * Curva de capital: um ponto por aposta liquidada e por transação, em ordem cronológica.
 * O primeiro ponto é a banca inicial.
 */
export function equityCurve<B extends CalcBet>(
  bets: readonly EvaluatedBet<B>[],
  initialBankroll = 0,
  transactions: readonly Transaction[] = [],
): EquityPoint[] {
  type Ev = { t: number; date: string; profit: number; flow: number; bet: boolean };
  const events: Ev[] = [];
  for (const b of bets) {
    if (!isSettledOutcome(b.outcome)) continue;
    events.push({
      t: time(b.bet.placedAt),
      date: b.bet.placedAt,
      profit: b.profit,
      flow: 0,
      bet: true,
    });
  }
  for (const tx of transactions) {
    events.push({
      t: time(tx.date),
      date: tx.date,
      profit: 0,
      flow: tx.type === 'deposit' ? tx.amount : -tx.amount,
      bet: false,
    });
  }
  events.sort((a, b) => a.t - b.t);
  const profit = new Sum();
  const flows = new Sum();
  let count = 0;
  const points: EquityPoint[] = [];
  if (events.length > 0) {
    points.push({ date: events[0]!.date, profit: 0, capital: initialBankroll, bets: 0 });
  }
  for (const e of events) {
    profit.add(e.profit);
    flows.add(e.flow);
    if (e.bet) count++;
    points.push({
      date: e.date,
      profit: profit.value,
      capital: Math.round((initialBankroll + flows.value + profit.value) * 1e6) / 1e6,
      bets: count,
    });
  }
  return points;
}

/** Reduz a curva a no máximo `max` pontos, preservando o primeiro e o último. */
export function downsample<T>(points: readonly T[], max: number): T[] {
  if (points.length <= max || max < 2) return [...points];
  const out: T[] = [];
  const step = (points.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) out.push(points[Math.round(i * step)]!);
  return out;
}

/** Calcula todas as métricas agregadas a partir de apostas já avaliadas. */
export function computeStatsFromEvaluated<B extends CalcBet>(
  evaluated: readonly EvaluatedBet<B>[],
  options: StatsOptions = {},
): Stats {
  const initial = options.initialBankroll ?? 0;
  const transactions = options.transactions ?? [];
  const sorted = sortChronologically(evaluated);

  const byOutcome = emptyOutcomes();
  const staked = new Sum();
  const profit = new Sum();
  const grossProfit = new Sum();
  const grossLoss = new Sum();
  const openStake = new Sum();
  const pendingReturn = new Sum();
  const pendingProfit = new Sum();
  let biggestWonOdds: number | null = null;
  const oddsSum = new Sum();
  const selectionOdds = new Sum();
  let selectionCount = 0;
  const oddsStake = new Sum();
  const clvSum = new Sum();
  const clvStakeSum = new Sum();
  const clvStake = new Sum();
  const commissions = new Sum();
  const closingProfit = new Sum();
  const expected = new Sum();
  let wins = 0;
  let losses = 0;
  let settled = 0;
  let biggestWin = 0;
  let biggestLoss = 0;
  let biggestStake = 0;
  let clvCount = 0;
  let clvAbove = 0;
  let clvBelow = 0;
  const fmt = options.timeZone
    ? new Intl.DateTimeFormat('en-CA', { timeZone: options.timeZone, dateStyle: 'short' })
    : null;

  for (const e of sorted) {
    const b = e.bet;
    const exposure = betExposure(b);
    byOutcome[e.outcome]++;
    if (e.outcome === 'pending') {
      const potential = betPotential(b);
      openStake.add(exposure);
      pendingReturn.add(potential.gross);
      pendingProfit.add(potential.profit);
      continue;
    }
    if (e.outcome === 'cancelled') continue;
    settled++;
    staked.add(exposure);
    profit.add(e.profit);
    if (e.profit > 0) grossProfit.add(e.profit);
    if (e.profit < 0) grossLoss.add(-e.profit);
    if (e.profit > biggestWin) biggestWin = e.profit;
    if (-e.profit > biggestLoss) biggestLoss = -e.profit;
    if (exposure > biggestStake) biggestStake = exposure;
    oddsSum.add(b.odds);
    const legs = b.selections?.length ? b.selections.map((leg) => leg.odds) : [b.odds];
    for (const odd of legs) {
      selectionOdds.add(odd);
      selectionCount++;
    }
    oddsStake.add(b.odds * exposure);
    const w = outcomeWeights(e.outcome);
    if (e.outcome === 'win' && b.odds > (biggestWonOdds ?? 0)) biggestWonOdds = b.odds;
    wins += w.win;
    losses += w.loss;
    commissions.add(betCommission(b, e.profit));
    closingProfit.add(profitAtClosing(b, e.profit));
    if (b.closingOdds && b.closingOdds > 1) {
      const clv = closingLineValue(b.odds, b.closingOdds);
      clvCount++;
      clvSum.add(clv);
      clvStakeSum.add(clv * exposure);
      clvStake.add(exposure);
      if (b.odds > b.closingOdds) clvAbove++;
      else if (b.odds < b.closingOdds) clvBelow++;
    }
    if (b.probability != null && b.probability > 0) {
      const probability = b.probability / 100;
      expected.add(
        b.adjustments?.side === 'lay'
          ? b.stake * probability - exposure * (1 - probability)
          : b.stake * (probability * b.odds - 1),
      );
    }
  }

  const deposits = new Sum();
  const withdrawals = new Sum();
  for (const tx of transactions) (tx.type === 'deposit' ? deposits : withdrawals).add(tx.amount);

  const settledBets = sorted.filter((e) => isSettledOutcome(e.outcome));
  const firstBetAt = sorted[0]?.bet.placedAt ?? null;
  const lastBetAt = sorted[sorted.length - 1]?.bet.placedAt ?? null;
  let betsPerDay: number | null = null;
  if (sorted.length > 0) {
    const first = dayKey(time(firstBetAt!), fmt);
    const last = dayKey(time(lastBetAt!), fmt);
    const days = Math.round((Date.parse(last) - Date.parse(first)) / DAY) + 1;
    betsPerDay = sorted.length / Math.max(days, 1);
  }

  const curve = equityCurve(settledBets, initial, transactions);
  const dd = maxDrawdown(curve.map((p) => p.capital));
  const st = streaks(
    settledBets.map((e) => e.outcome),
    options.voidBreaksStreak ?? false,
  );

  const twrEvents: TwrEvent[] = [
    ...settledBets.map((e) => ({ date: e.bet.placedAt, profit: e.profit })),
    ...transactions.map((tx) => ({
      date: tx.date,
      flow: tx.type === 'deposit' ? tx.amount : -tx.amount,
    })),
  ];
  const twr =
    initial > 0 || transactions.length > 0 ? timeWeightedReturn(initial, twrEvents) : null;

  const netFlows = deposits.value - withdrawals.value;
  const capitalBeforeOpen = initial + netFlows + profit.value;
  const currentCapital = Math.round((capitalBeforeOpen - openStake.value) * 1e6) / 1e6;

  let irr: number | null = null;
  const start = options.startDate ?? firstBetAt;
  const end = lastBetAt;
  if (start && end && settled > 0) {
    const flows: CashFlow[] = [];
    if (initial > 0) flows.push({ amount: -initial, date: start });
    for (const tx of transactions) {
      flows.push({ amount: tx.type === 'deposit' ? -tx.amount : tx.amount, date: tx.date });
    }
    const lastDate = [end, ...transactions.map((t) => t.date)].reduce((a, b) =>
      time(a) > time(b) ? a : b,
    );
    flows.push({ amount: capitalBeforeOpen, date: lastDate });
    irr = xirr(flows);
  }

  return {
    betCount: sorted.length,
    settledCount: settled,
    pendingCount: byOutcome.pending,
    byOutcome,
    wins,
    losses,
    hitRate: ratio(wins, wins + losses),
    totalStaked: staked.value,
    averageStake: ratio(staked.value, settled),
    profit: profit.value,
    grossProfit: grossProfit.value,
    grossLoss: grossLoss.value,
    roi: ratio(profit.value, staked.value),
    progression: initial > 0 ? profit.value / initial : null,
    currentCapital,
    openStake: openStake.value,
    pendingReturn: pendingReturn.value,
    pendingProfit: pendingProfit.value,
    biggestWonOdds,
    deposits: deposits.value,
    withdrawals: withdrawals.value,
    profitFactor: ratio(grossProfit.value, grossLoss.value),
    stakeToProfitRatio: ratio(staked.value, profit.value),
    averageOdds: ratio(oddsSum.value, settled),
    averageSelectionOdds: ratio(selectionOdds.value, selectionCount),
    weightedAverageOdds: ratio(oddsStake.value, staked.value),
    averageProfit: ratio(profit.value, settled),
    biggestWin,
    biggestLoss,
    biggestStake,
    betsPerDay,
    longestWinStreak: st.win,
    longestLossStreak: st.loss,
    maxDrawdown: dd.value,
    maxDrawdownPct: dd.pct,
    twr,
    irr,
    clv: ratio(clvSum.value, clvCount),
    clvWeighted: ratio(clvStakeSum.value, clvStake.value),
    clvCount,
    clvAbove,
    clvBelow,
    commissions: commissions.value,
    closingProfit: closingProfit.value,
    closingRoi: ratio(closingProfit.value, staked.value),
    expectedProfit: expected.value,
    firstBetAt,
    lastBetAt,
  };
}

/** Calcula todas as métricas agregadas de um conjunto de apostas. */
export function computeStats<B extends CalcBet>(
  bets: readonly B[],
  options: StatsOptions = {},
): Stats {
  return computeStatsFromEvaluated(evaluateBets(bets), options);
}
