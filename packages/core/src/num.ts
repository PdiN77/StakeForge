import Decimal from 'decimal.js';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export { Decimal };

/** Precisão interna: 6 casas decimais (micro-unidades). O arredondamento para 2 casas acontece só na exibição. */
export const SCALE = 1_000_000;

/** Converte um Decimal para number com 6 casas (meio para cima). */
export function toNum(d: Decimal): number {
  return d.toDecimalPlaces(6).toNumber();
}

/** Arredonda um number para 6 casas, eliminando ruído binário (0.1 + 0.2). */
export function clean(n: number): number {
  return Math.round(n * SCALE) / SCALE;
}

/**
 * Acumulador exato: soma em micro-unidades inteiras, evitando erro de ponto flutuante
 * mesmo com dezenas de milhares de parcelas.
 */
export class Sum {
  private units = 0;
  add(n: number): this {
    this.units += Math.round(n * SCALE);
    return this;
  }
  get value(): number {
    return this.units / SCALE;
  }
}

export function sum(values: Iterable<number>): number {
  const s = new Sum();
  for (const v of values) s.add(v);
  return s.value;
}

/** Divisão segura: devolve null quando o denominador é zero. */
export function ratio(numerator: number, denominator: number): number | null {
  if (denominator === 0 || !Number.isFinite(denominator)) return null;
  return numerator / denominator;
}
