import type { Settings } from '@stakeforge/client';
import { formatOdds, type OddsFormat } from '@stakeforge/core';
import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { api } from './api';
import i18n from './i18n';

export const DEFAULT_SETTINGS: Settings = {
  language: 'pt-BR',
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  oddsFormat: 'decimal',
  defaultCurrency: 'BRL',
  theme: 'dark',
  dateFormat: 'dd/MM/yyyy',
  numberFormat: 'pt-BR',
  voidBreaksStreak: false,
};

export const CURRENCIES = [
  'BRL',
  'USD',
  'EUR',
  'GBP',
  'AUD',
  'CAD',
  'CHF',
  'JPY',
  'CNY',
  'ARS',
  'MXN',
  'USDT',
];
const SYMBOLS: Record<string, string> = {
  BRL: 'R$',
  USD: 'US$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  CNY: 'CN¥',
  AUD: 'A$',
  CAD: 'C$',
  CHF: 'CHF',
  ARS: 'AR$',
  MXN: 'MX$',
  USDT: 'USDT',
};
export const currencySymbol = (c: string | null | undefined): string =>
  c ? (SYMBOLS[c] ?? c) : '';

export interface Fmt {
  settings: Settings;
  /** Número com 2 casas. */
  num: (n: number | null | undefined, digits?: number) => string;
  /** Valor monetário com símbolo da moeda do bankroll. */
  money: (n: number | null | undefined, currency?: string | null, digits?: number) => string;
  /** Valor monetário com sinal explícito (+/−). */
  signed: (n: number | null | undefined, currency?: string | null) => string;
  /** Fração → percentual com 2 casas; null vira "—". */
  pct: (n: number | null | undefined, digits?: number) => string;
  odds: (n: number | null | undefined, format?: OddsFormat) => string;
  date: (iso: string | null | undefined) => string;
  dateTime: (iso: string | null | undefined) => string;
  time: (iso: string | null | undefined) => string;
  monthName: (ym: string) => string;
  int: (n: number | null | undefined) => string;
}

const DASH = '—';

export function makeFmt(settings: Settings): Fmt {
  const loc = 'pt-BR';
  const nf = (d: number) =>
    new Intl.NumberFormat(loc, { minimumFractionDigits: d, maximumFractionDigits: d });
  const cache = new Map<number, Intl.NumberFormat>();
  const fmtN = (n: number, d: number) => {
    let f = cache.get(d);
    if (!f) cache.set(d, (f = nf(d)));
    // evita "-0,00"
    const v = Math.abs(n) < 0.5 / 10 ** d ? 0 : n;
    return f.format(v);
  };
  const parts = (iso: string) => {
    const f = new Intl.DateTimeFormat('en-GB', {
      timeZone: settings.timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const o: Record<string, string> = {};
    for (const p of f.formatToParts(new Date(iso))) o[p.type] = p.value;
    return o;
  };
  const date = (iso: string | null | undefined) => {
    if (!iso) return DASH;
    const p = parts(iso);
    return settings.dateFormat
      .replace('dd', p.day!)
      .replace('MM', p.month!)
      .replace('yyyy', p.year!);
  };
  const time = (iso: string | null | undefined) => {
    if (!iso) return DASH;
    const p = parts(iso);
    return `${p.hour}:${p.minute}`;
  };
  const money: Fmt['money'] = (n, currency, digits = 2) => {
    if (n == null || !Number.isFinite(n)) return DASH;
    const sym = currencySymbol(currency);
    return sym ? `${sym} ${fmtN(n, digits)}` : fmtN(n, digits);
  };
  return {
    settings,
    num: (n, d = 2) => (n == null || !Number.isFinite(n) ? DASH : fmtN(n, d)),
    int: (n) => (n == null ? DASH : new Intl.NumberFormat(loc).format(n)),
    money,
    signed: (n, currency) => {
      if (n == null || !Number.isFinite(n)) return DASH;
      const abs = money(Math.abs(n), currency);
      return n > 0.004 ? `+${abs}` : n < -0.004 ? `−${abs}` : abs;
    },
    pct: (n, d = 2) => (n == null || !Number.isFinite(n) ? DASH : `${fmtN(n * 100, d)}%`),
    odds: (n, format = settings.oddsFormat) => (n == null ? DASH : formatOdds(n, format, loc)),
    date,
    time,
    dateTime: (iso) => (iso ? `${date(iso)} ${time(iso)}` : DASH),
    monthName: (ym) => {
      const [y, m] = ym.split('-').map(Number) as [number, number];
      const name = new Intl.DateTimeFormat(settings.language, {
        month: 'long',
        timeZone: 'UTC',
      }).format(new Date(Date.UTC(y, m - 1, 15)));
      return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${y}`;
    },
  };
}

const Ctx = createContext<Fmt>(makeFmt(DEFAULT_SETTINGS));

export function SettingsProvider({ children }: { children: ReactNode }) {
  const { data } = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.settings.get(),
    staleTime: Infinity,
  });
  const settings = data ?? DEFAULT_SETTINGS;
  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
    document.documentElement.lang = settings.language;
    try {
      localStorage.setItem('sf-theme', settings.theme);
    } catch {
      /* armazenamento indisponível */
    }
    if (i18n.language !== settings.language) void i18n.changeLanguage(settings.language);
  }, [settings.theme, settings.language]);
  const fmt = useMemo(() => makeFmt(settings), [settings]);
  return <Ctx.Provider value={fmt}>{children}</Ctx.Provider>;
}

export const useFmt = (): Fmt => useContext(Ctx);

/** Classe de cor para lucro/prejuízo. */
export function tone(n: number | null | undefined): string {
  if (n == null || Math.abs(n) < 0.005) return 'text-fg';
  return n > 0 ? 'text-pos' : 'text-neg';
}

/** ISO → valor de <input type="datetime-local"> no fuso configurado. */
export function toLocalInput(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return '';
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(new Date(iso))) o[p.type] = p.value;
  return `${o.year}-${o.month}-${o.day}T${o.hour}:${o.minute}`;
}

/** Valor de datetime-local (hora de parede no fuso configurado) → ISO UTC. */
export function fromLocalInput(value: string, timeZone: string): string | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!m) return null;
  const guess = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!);
  const back = toLocalInput(new Date(guess).toISOString(), timeZone);
  const b = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(back)!;
  const shown = Date.UTC(+b[1]!, +b[2]! - 1, +b[3]!, +b[4]!, +b[5]!);
  return new Date(guess - (shown - guess)).toISOString();
}
