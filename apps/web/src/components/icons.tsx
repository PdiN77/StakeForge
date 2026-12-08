import { Banknote, Check, CircleSlash, Clock, RotateCcw, X, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/**
 * Ícones próprios do StakeForge (traço 1.75, grade 24). Um desenho por esporte,
 * para a linha de aposta ser reconhecida pelo ícone e não por uma bolinha colorida.
 */
const SPORT_PATHS: Record<string, ReactNode> = {
  soccer: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m12 8 3.6 2.6-1.4 4.2H9.8L8.4 10.6z" />
      <path d="M12 3v5M20.6 9.5l-5 1.1M17.5 19.2l-3.3-4.4M6.5 19.2l3.3-4.4M3.4 9.5l5 1.1" />
    </>
  ),
  basketball: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3v18" />
      <path d="M5.6 5.6c3 2.6 3 10.2 0 12.8M18.4 5.6c-3 2.6-3 10.2 0 12.8" />
    </>
  ),
  tennis: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M5.2 6.2c3.6 1.4 5.2 6 3 11.800M18.800 17.800c-3.600-1.400-5.200-6-3-11.800" />
    </>
  ),
  volleyball: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 12c0-4 1.500-7 4-8.200M12 12c3.500 2 6.800 2 8.800.600M12 12c-3.500 2-5.200 4.800-5 7.600" />
      <path d="M7 4.600c1.800 2 2 4.800.800 7.800M20.200 8.400c-2.600-.600-5.200.400-7 2.800M9.800 20.700c.800-2.500 3-4.300 6.200-4.700" />
    </>
  ),
  football: (
    <>
      <path d="M4 20c-1.500-6 2-14.500 16-16 1.500 6-2 14.500-16 16z" />
      <path d="m9 15 6-6M10.500 11.500l2 2M12.500 9.500l2 2" />
    </>
  ),
  baseball: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M6.300 5c2.400 4.200 2.400 9.800 0 14M17.700 5c-2.400 4.200-2.400 9.800 0 14" />
      <path d="M8.600 9h-1.600M8.900 12H7M8.600 15H7M15.400 9H17M15.100 12H17M15.400 15H17" />
    </>
  ),
  hockey: (
    <>
      <path d="M6 3v12.500c0 2 1.200 3.500 3.500 3.500H14" />
      <path d="M6 15.500h6" />
      <ellipse cx="18" cy="18.500" rx="3" ry="1.500" />
    </>
  ),
  glove: (
    <>
      <path d="M8 13V7.500a4.500 4.500 0 0 1 9 0V9h.500A2.500 2.500 0 0 1 20 11.500c0 2.500-1.500 4-4 4.500H8z" />
      <path d="M8 16h8v4H8zM8 11H6.500A2.500 2.500 0 0 0 4 13.500 2.500 2.500 0 0 0 6.500 16H8" />
    </>
  ),
  gamepad: (
    <>
      <path d="M7 8h10a5 5 0 0 1 5 5c0 2.500-1 5-3 5-1.800 0-2.500-2-4-2H9c-1.500 0-2.200 2-4 2-2 0-3-2.500-3-5a5 5 0 0 1 5-5z" />
      <path d="M7 11.500v3M5.500 13h3M15.500 12.200h.010M18 13.800h.010" />
    </>
  ),
  flag: (
    <>
      <path d="M5 21V4M5 4h14v9H5" />
      <path d="M9.700 4v9M14.300 4v9M5 8.500h14" />
    </>
  ),
  horseshoe: (
    <>
      <path d="M6 20V11a6 6 0 0 1 12 0v9h-3.500v-9a2.500 2.500 0 0 0-5 0v9z" />
      <path d="M7.800 14h.010M7.800 17h.010M16.200 14h.010M16.200 17h.010" />
    </>
  ),
  handball: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m12 7 4.300 2.500v5L12 17l-4.300-2.500v-5z" />
      <path d="M12 3v4M19.800 7.500l-3.500 2M19.800 16.500l-3.500-2M12 21v-4M4.200 16.500l3.500-2M4.200 7.500l3.500 2" />
    </>
  ),
  rugby: (
    <>
      <ellipse cx="12" cy="12" rx="9.500" ry="5.500" transform="rotate(-35 12 12)" />
      <path d="m7.500 15.200 9-6.400M10.300 10.700l1.500 2.100M12.800 8.900l1.500 2.100" />
    </>
  ),
  golf: (
    <>
      <path d="M11 18V3l7 3.500-7 3.500" />
      <ellipse cx="11" cy="19" rx="6" ry="2" />
    </>
  ),
  paddle: (
    <>
      <path d="M13.500 3a6.500 6.500 0 0 1 4.600 11.100c-1.500 1.500-3.600 1.400-5 .900L8 20.100a2 2 0 0 1-2.800 0l-.300-.300a2 2 0 0 1 0-2.800l5.100-5.100c-.500-1.400-.600-3.500.900-5A6.500 6.500 0 0 1 13.500 3z" />
      <circle cx="18.500" cy="19" r="1.800" />
    </>
  ),
  cricket: (
    <>
      <path d="m13.500 4 6.500 6.500-9 9-3-.500-3 3-1.500-1.500 3-3-.500-3z" />
      <circle cx="6" cy="6" r="2" />
    </>
  ),
  bike: (
    <>
      <circle cx="5.500" cy="16.500" r="3.500" />
      <circle cx="18.500" cy="16.500" r="3.500" />
      <path d="M5.500 16.500 9 8h5.500l4 8.500M9 8l4 8.500M8 5h3M15 5h2.500" />
    </>
  ),
  trophy: (
    <>
      <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
      <path d="M8 6H5v1.500A3 3 0 0 0 8 10.500M16 6h3v1.500a3 3 0 0 1-3 3M12 13v4M8.500 20h7M10 17h4v3h-4z" />
    </>
  ),
};

const SPORT_KEYS: [RegExp, string][] = [
  [/futebol americano|american football|nfl/, 'football'],
  [/futebol|soccer|futsal/, 'soccer'],
  [/basquete|basket|nba/, 'basketball'],
  [/t[eê]nis de mesa|table tennis|ping/, 'paddle'],
  [/t[eê]nis|tennis|padel|badminton/, 'tennis'],
  [/v[oô]lei|volley/, 'volleyball'],
  [/beisebol|baseball|softbol/, 'baseball'],
  [/h[oó]quei|hockey/, 'hockey'],
  [/mma|ufc|boxe|box|luta|jud[oô]|karat/, 'glove'],
  [/e-?sports?|games?|cs|lol|dota|valorant/, 'gamepad'],
  [/f[oó]rmula|f1|automobil|motor|nascar|moto/, 'flag'],
  [/caval|turfe|horse|galgo/, 'horseshoe'],
  [/handebol|handball|polo/, 'handball'],
  [/rugby|r[uú]gbi/, 'rugby'],
  [/golfe|golf/, 'golf'],
  [/cr[ií]quete|cricket/, 'cricket'],
  [/ciclismo|cycling|bike/, 'bike'],
];

export function sportIconKey(name: string | null | undefined): string {
  const n = (name ?? '').toLowerCase();
  for (const [re, key] of SPORT_KEYS) if (re.test(n)) return key;
  return 'trophy';
}

export function SportIcon({
  name,
  size = 16,
  className,
}: {
  name: string | null | undefined;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
      data-sport-icon={sportIconKey(name)}
    >
      {SPORT_PATHS[sportIconKey(name)]}
    </svg>
  );
}

export const STATUS_ICON: Record<string, LucideIcon> = {
  pending: Clock,
  won: Check,
  lost: X,
  void: RotateCcw,
  half_won: Check,
  half_lost: X,
  cashout: Banknote,
  cancelled: CircleSlash,
};

export function StatusIcon({ status, size = 13 }: { status: string; size?: number }) {
  const Icon = STATUS_ICON[status] ?? CircleSlash;
  return <Icon size={size} aria-hidden />;
}

/** Texto legível (preto ou branco) sobre uma cor de fundo #rrggbb. */
export function readableOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return '#fff';
  const v = parseInt(m[1]!, 16);
  const [r, g, b] = [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const blackContrast = (lum + 0.05) / 0.05;
  const whiteContrast = 1.05 / (lum + 0.05);
  return blackContrast > whiteContrast ? '#000' : '#fff';
}
