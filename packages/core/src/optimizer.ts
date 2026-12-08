import { kellyFraction } from './bet.js';

/** PRNG determinístico (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface StakeRule {
  op: 'mul' | 'add' | 'sub' | 'div';
  value: number;
  /** Aplica sobre o último valor ou sobre o valor base. */
  base: 'last' | 'base';
}

/** Resultado unitário: quanto 1 unidade apostada rende (ganha: odd−1; perdida: −1; void: 0). */
export interface SampleOutcome {
  odds: number;
  factor: number;
}

export type OptimizerSource =
  | { kind: 'random'; bets: number; odds: number; maxOdds?: number; winRate: number }
  | { kind: 'sample'; bets: number; outcomes: SampleOutcome[]; replay?: boolean };

export interface OptimizerConfig {
  source: OptimizerSource;
  initialBankroll: number;
  /** fixed: valor em moeda; percent: % da banca atual; kelly: fração de Kelly da banca atual. */
  stakeMode: 'fixed' | 'percent' | 'kelly';
  /** Valor base (moeda) ou % base, conforme stakeMode. Ignorado em kelly. */
  baseStake: number;
  onWin?: StakeRule | null;
  onLoss?: StakeRule | null;
  /** Depois de uma vitória, voltar ao valor base. */
  resetOnWin?: boolean;
  resetOnLoss?: boolean;
  /** Multiplicador de Kelly (1 = Kelly cheio, 0,5 = meio Kelly). */
  kellyMultiplier?: number;
  minStake?: number | null;
  maxStake?: number | null;
  /** Para a simulação quando a banca chega a zero. Padrão: true. */
  stopOnBust?: boolean;
  /** Nº de simulações Monte Carlo (1–1000). */
  simulations?: number;
  seed?: number | null;
}

export interface SimulationResult {
  profit: number;
  roi: number | null;
  finalCapital: number;
  progression: number | null;
  bets: number;
  staked: number;
  wins: number;
  losses: number;
  voids: number;
  maxDrawdown: number;
  longestWinStreak: number;
  longestLossStreak: number;
  biggestWin: number;
  biggestLoss: number;
  biggestStake: number;
  busted: boolean;
}

export interface OptimizerResult {
  seed: number;
  simulations: number;
  /** Simulação destacada (a de capital final mediano). */
  highlighted: SimulationResult & { index: number; curve: number[] };
  distribution: {
    median: number;
    mean: number;
    p5: number;
    p95: number;
    min: number;
    max: number;
    bustProbability: number;
    profitProbability: number;
  };
  /** Faixa percentil do capital por passo (índice 0 = banca inicial). */
  band: { step: number; p5: number; p50: number; p95: number }[];
}

export const OPTIMIZER_PRESETS = {
  flat: { stakeMode: 'fixed', baseStake: 10, onWin: null, onLoss: null, resetOnWin: false },
  martingale: {
    stakeMode: 'fixed',
    baseStake: 10,
    onWin: null,
    onLoss: { op: 'mul', value: 2, base: 'last' },
    resetOnWin: true,
  },
  dalembert: {
    stakeMode: 'fixed',
    baseStake: 50,
    onWin: { op: 'add', value: -10, base: 'last' },
    onLoss: { op: 'add', value: 10, base: 'last' },
    resetOnWin: false,
  },
  customPercent: {
    stakeMode: 'percent',
    baseStake: 5,
    onWin: null,
    onLoss: { op: 'add', value: 1, base: 'last' },
    resetOnWin: true,
  },
  kelly: {
    stakeMode: 'kelly',
    baseStake: 0,
    onWin: null,
    onLoss: null,
    resetOnWin: false,
    kellyMultiplier: 0.5,
  },
} as const satisfies Record<string, Partial<OptimizerConfig>>;

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (idx - lo);
}

function applyRule(rule: StakeRule, last: number, base: number): number {
  const from = rule.base === 'last' ? last : base;
  switch (rule.op) {
    case 'mul':
      return from * rule.value;
    case 'div':
      return rule.value === 0 ? from : from / rule.value;
    case 'sub':
      return from - rule.value;
    case 'add':
      return from + rule.value;
  }
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Simulação Monte Carlo de uma estratégia de stake. Determinística para a mesma seed. */
export function simulate(config: OptimizerConfig): OptimizerResult {
  const sims = Math.min(1000, Math.max(1, Math.floor(config.simulations ?? 1)));
  const seed = config.seed ?? Math.floor(Math.random() * 2 ** 31);
  const rand = mulberry32(seed);
  const stopOnBust = config.stopOnBust ?? true;
  const src = config.source;
  const n = Math.max(0, Math.floor(src.bets));
  const initial = config.initialBankroll;
  const oddsSpread = src.kind === 'random' ? Math.max(0, (src.maxOdds ?? src.odds) - src.odds) : 0;

  let kellyP = 0;
  let kellyOdds = 0;
  if (src.kind === 'random') {
    kellyP = src.winRate;
    kellyOdds = src.odds + oddsSpread / 2;
  } else if (src.outcomes.length > 0) {
    const decided = src.outcomes.filter((o) => o.factor !== 0);
    kellyP = decided.length ? decided.filter((o) => o.factor > 0).length / decided.length : 0;
    kellyOdds = src.outcomes.reduce((s, o) => s + o.odds, 0) / src.outcomes.length;
  }
  const kellyPct =
    Math.max(0, kellyFraction(kellyP, kellyOdds)) * (config.kellyMultiplier ?? 1) * 100;

  const results: SimulationResult[] = [];
  const curves: Float64Array[] = [];

  for (let s = 0; s < sims; s++) {
    let capital = initial;
    const base = config.stakeMode === 'kelly' ? kellyPct : config.baseStake;
    let level = base;
    let staked = 0;
    let wins = 0;
    let losses = 0;
    let voids = 0;
    let peak = capital;
    let dd = 0;
    let ws = 0;
    let ls = 0;
    let maxWs = 0;
    let maxLs = 0;
    let bigWin = 0;
    let bigLoss = 0;
    let bigStake = 0;
    let played = 0;
    let busted = false;
    const curve = new Float64Array(n + 1);
    curve[0] = capital;

    for (let i = 0; i < n; i++) {
      let factor: number;
      if (src.kind === 'random') {
        const odds = oddsSpread ? src.odds + rand() * oddsSpread : src.odds;
        factor = rand() < src.winRate ? odds - 1 : -1;
      } else {
        const o = src.outcomes[src.replay ? i : Math.floor(rand() * src.outcomes.length)] ?? {
          odds: 1,
          factor: 0,
        };
        factor = o.factor;
      }

      let stake = config.stakeMode === 'fixed' ? level : (capital * level) / 100;
      if (config.minStake != null && stake < config.minStake) stake = config.minStake;
      if (config.maxStake != null && stake > config.maxStake) stake = config.maxStake;
      if (stake < 0) stake = 0;
      if (stopOnBust && stake > capital) stake = capital;
      stake = round2(stake);

      if (stopOnBust && (capital <= 0 || stake <= 0)) {
        busted = capital <= 0.005;
        for (let j = i + 1; j <= n; j++) curve[j] = capital;
        break;
      }

      const pnl = round2(stake * factor);
      capital = round2(capital + pnl);
      staked += stake;
      played++;
      if (stake > bigStake) bigStake = stake;
      if (pnl > bigWin) bigWin = pnl;
      if (-pnl > bigLoss) bigLoss = -pnl;
      if (capital > peak) peak = capital;
      if (peak - capital > dd) dd = peak - capital;

      if (factor > 0) {
        wins++;
        ws++;
        ls = 0;
        if (ws > maxWs) maxWs = ws;
        level = config.resetOnWin
          ? base
          : config.onWin
            ? applyRule(config.onWin, level, base)
            : level;
      } else if (factor < 0) {
        losses++;
        ls++;
        ws = 0;
        if (ls > maxLs) maxLs = ls;
        level = config.resetOnLoss
          ? base
          : config.onLoss
            ? applyRule(config.onLoss, level, base)
            : level;
      } else {
        voids++;
      }
      if (level < 0) level = 0;
      curve[i + 1] = capital;
      if (stopOnBust && capital <= 0.005) {
        busted = true;
        for (let j = i + 2; j <= n; j++) curve[j] = capital;
        break;
      }
    }
    if (!stopOnBust && capital <= 0) busted = true;

    const profit = round2(capital - initial);
    results.push({
      profit,
      roi: staked > 0 ? profit / staked : null,
      finalCapital: capital,
      progression: initial > 0 ? profit / initial : null,
      bets: played,
      staked: round2(staked),
      wins,
      losses,
      voids,
      maxDrawdown: round2(dd),
      longestWinStreak: maxWs,
      longestLossStreak: maxLs,
      biggestWin: bigWin,
      biggestLoss: bigLoss,
      biggestStake: bigStake,
      busted,
    });
    curves.push(curve);
  }

  const order = results.map((r, i) => ({ i, c: r.finalCapital })).sort((a, b) => a.c - b.c);
  const finals = order.map((o) => o.c);
  const medianIndex = order[Math.floor((order.length - 1) / 2)]!.i;

  const maxPoints = 200;
  const stride = Math.max(1, Math.ceil(n / maxPoints));
  const steps: number[] = [];
  for (let i = 0; i <= n; i += stride) steps.push(i);
  if (steps[steps.length - 1] !== n) steps.push(n);
  const band = steps.map((step) => {
    const col = curves.map((c) => c[step]!).sort((a, b) => a - b);
    return {
      step,
      p5: round2(percentile(col, 0.05)),
      p50: round2(percentile(col, 0.5)),
      p95: round2(percentile(col, 0.95)),
    };
  });

  return {
    seed,
    simulations: sims,
    highlighted: {
      ...results[medianIndex]!,
      index: medianIndex,
      curve: steps.map((st) => curves[medianIndex]![st]!),
    },
    distribution: {
      median: round2(percentile(finals, 0.5)),
      mean: round2(finals.reduce((a, b) => a + b, 0) / finals.length),
      p5: round2(percentile(finals, 0.05)),
      p95: round2(percentile(finals, 0.95)),
      min: finals[0]!,
      max: finals[finals.length - 1]!,
      bustProbability: results.filter((r) => r.busted).length / sims,
      profitProbability: results.filter((r) => r.profit > 0).length / sims,
    },
    band,
  };
}
