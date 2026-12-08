import type { CalcBet } from '../src/index.js';

let seq = 0;
/** Cria uma aposta simples; datas avançam 1 h por chamada se não informadas. */
export function bet(partial: Partial<CalcBet> = {}): CalcBet {
  const placedAt =
    partial.placedAt ?? new Date(Date.UTC(2026, 5, 1) + seq++ * 3_600_000).toISOString();
  return { type: 'single', status: 'won', odds: 2, stake: 100, ...partial, placedAt };
}
