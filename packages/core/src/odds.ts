export type OddsFormat = 'decimal' | 'fractional' | 'american';

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/** Odd decimal → fracionária "num/den" (aproximação com denominador ≤ 100). */
export function decimalToFractional(decimal: number): string {
  const target = decimal - 1;
  if (!(target > 0)) return '0/1';
  let bestNum = Math.round(target);
  let bestDen = 1;
  let bestErr = Math.abs(target - bestNum);
  for (let den = 1; den <= 100 && bestErr > 1e-9; den++) {
    const num = Math.round(target * den);
    const err = Math.abs(target - num / den);
    if (err < bestErr - 1e-12) {
      bestErr = err;
      bestNum = num;
      bestDen = den;
    }
  }
  const g = gcd(bestNum, bestDen) || 1;
  return `${bestNum / g}/${bestDen / g}`;
}

/** Odd decimal → americana (inteiro; positivo para ≥ 2,00, negativo abaixo). */
export function decimalToAmerican(decimal: number): number {
  if (!(decimal > 1)) return 0;
  return decimal >= 2 ? Math.round((decimal - 1) * 100) : Math.round(-100 / (decimal - 1));
}

export function fractionalToDecimal(fraction: string): number | null {
  const m = /^\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*$/.exec(fraction);
  if (!m) return null;
  const den = Number(m[2]);
  if (den === 0) return null;
  return Number(m[1]) / den + 1;
}

export function americanToDecimal(american: number): number | null {
  if (!Number.isFinite(american) || american === 0) return null;
  return american > 0 ? american / 100 + 1 : 100 / -american + 1;
}

/** Converte qualquer formato para decimal. */
export function toDecimalOdds(value: string | number, format: OddsFormat): number | null {
  if (format === 'fractional') return fractionalToDecimal(String(value));
  const n = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  return format === 'american' ? americanToDecimal(n) : n;
}

/** Formata uma odd decimal no formato escolhido. */
export function formatOdds(
  decimal: number,
  format: OddsFormat = 'decimal',
  locale = 'pt-BR',
): string {
  if (!Number.isFinite(decimal)) return '—';
  if (format === 'fractional') return decimalToFractional(decimal);
  if (format === 'american') {
    const a = decimalToAmerican(decimal);
    return a > 0 ? `+${a}` : String(a);
  }
  return decimal.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 3 });
}
