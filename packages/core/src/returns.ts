export interface CashFlow {
  amount: number;
  date: string | Date;
}

const DAY = 86_400_000;

function npv(rate: number, flows: { amount: number; years: number }[]): number {
  let total = 0;
  for (const f of flows) total += f.amount / Math.pow(1 + rate, f.years);
  return total;
}

function dnpv(rate: number, flows: { amount: number; years: number }[]): number {
  let total = 0;
  for (const f of flows) total -= (f.years * f.amount) / Math.pow(1 + rate, f.years + 1);
  return total;
}

/**
 * TIR anualizada (XIRR) de fluxos datados. Aportes negativos, retiradas e capital final positivos.
 * Newton-Raphson com fallback por bisseção. Devolve null quando não há raiz
 * (fluxos sem troca de sinal, tudo na mesma data, ou não converge).
 */
export function xirr(cashFlows: CashFlow[]): number | null {
  if (cashFlows.length < 2) return null;
  const times = cashFlows.map((f) => new Date(f.date).getTime());
  if (times.some((t) => Number.isNaN(t))) return null;
  const t0 = Math.min(...times);
  const flows = cashFlows.map((f, i) => ({
    amount: f.amount,
    years: (times[i]! - t0) / (365 * DAY),
  }));
  if (!flows.some((f) => f.amount > 0) || !flows.some((f) => f.amount < 0)) return null;
  if (flows.every((f) => f.years === 0)) return null;

  let rate = 0.1;
  for (let i = 0; i < 100; i++) {
    const value = npv(rate, flows);
    const slope = dnpv(rate, flows);
    if (!Number.isFinite(value) || !Number.isFinite(slope) || slope === 0) break;
    const next = rate - value / slope;
    if (!Number.isFinite(next) || next <= -1) break;
    if (Math.abs(next - rate) < 1e-10) return Math.abs(npv(next, flows)) < 1e-4 ? next : null;
    rate = next;
  }

  let lo = -0.999999;
  let hi = 1e9;
  let flo = npv(lo, flows);
  const fhi = npv(hi, flows);
  if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo * fhi > 0) return null;
  for (let i = 0; i < 300; i++) {
    const mid = (lo + hi) / 2;
    const fmid = npv(mid, flows);
    if (Math.abs(fmid) < 1e-9 || (hi - lo) / 2 < 1e-12) return mid;
    if (flo * fmid < 0) {
      hi = mid;
    } else {
      lo = mid;
      flo = fmid;
    }
  }
  return null;
}

export interface TwrEvent {
  date: string | Date;
  /** Variação do capital por resultado de apostas (lucro). */
  profit?: number;
  /** Fluxo externo: depósito positivo, retirada negativa. */
  flow?: number;
}

/**
 * TWR = Π(1 + r_i) − 1. Cada depósito/retirada fecha um sub-período;
 * r_i = lucro do sub-período / capital no início do sub-período.
 * Devolve null se algum sub-período com lucro começa com capital ≤ 0.
 */
export function timeWeightedReturn(initialCapital: number, events: TwrEvent[]): number | null {
  const sorted = [...events].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  );
  let start = initialCapital;
  let periodProfit = 0;
  let product = 1;
  const close = (): boolean => {
    if (periodProfit !== 0) {
      if (start <= 0) return false;
      product *= 1 + periodProfit / start;
    }
    return true;
  };
  for (const e of sorted) {
    if (e.flow) {
      if (!close()) return null;
      start = start + periodProfit + e.flow;
      periodProfit = 0;
    }
    if (e.profit) periodProfit += e.profit;
  }
  if (!close()) return null;
  return product - 1;
}
