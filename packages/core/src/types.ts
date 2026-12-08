/** Status de liquidação de uma aposta. */
export type BetStatus =
  'pending' | 'won' | 'lost' | 'void' | 'half_won' | 'half_lost' | 'cashout' | 'cancelled';
export const BET_STATUSES: readonly BetStatus[] = [
  'pending',
  'won',
  'lost',
  'void',
  'half_won',
  'half_lost',
  'cashout',
  'cancelled',
];

/** Status possível de uma seleção dentro de múltipla/sistema (sem cashout). */
export type SelectionStatus = Exclude<BetStatus, 'cashout'>;

export type BetType = 'single' | 'multiple' | 'system';
export const BET_TYPES: readonly BetType[] = ['single', 'multiple', 'system'];

export interface BetAdjustments {
  side?: 'simple' | 'back' | 'lay';
  commissionAmount?: number;
  commissionBasis?: 'stake' | 'return' | 'profit';
  winBonus?: number;
  /** Retorno bruto informado no campo Each-Way de uma aposta simples. */
  eachWayReturn?: number;
}

/** Resultado classificado de uma aposta, usado em taxa de acerto, sequências e tabela por status. */
export type BetOutcome =
  | 'pending'
  | 'win'
  | 'loss'
  | 'half_win'
  | 'half_loss'
  | 'void'
  | 'cashout_pos'
  | 'cashout_neg'
  | 'cashout_even'
  | 'cancelled';

export const BET_OUTCOMES: readonly BetOutcome[] = [
  'win',
  'loss',
  'half_win',
  'half_loss',
  'void',
  'cashout_pos',
  'cashout_neg',
  'cashout_even',
  'pending',
  'cancelled',
];

/** Pendentes e canceladas não entram em lucro, ROI, acerto nem curva. */
export function isSettledOutcome(o: BetOutcome): boolean {
  return o !== 'pending' && o !== 'cancelled';
}

export interface Selection {
  event?: string;
  competition?: string;
  market?: string;
  sportId?: number | null;
  categoryId?: number | null;
  competitionId?: number | null;
  betTypeId?: number | null;
  closingOdds?: number | null;
  probability?: number | null;
  odds: number;
  status: SelectionStatus;
}

/** Campos mínimos de uma aposta para o motor de cálculo. */
export interface CalcBet {
  type: BetType;
  status: BetStatus;
  /** Odd decimal. Em múltiplas, o produto das odds das seleções. */
  odds: number;
  /** Valor total apostado (em sistemas, a soma de todas as combinações). */
  stake: number;
  /** Valor recebido no cashout (obrigatório quando status = cashout). */
  cashoutValue?: number | null;
  freeBet?: boolean;
  /** Comissão em % (0–100) aplicada sobre o lucro positivo. */
  commission?: number | null;
  adjustments?: BetAdjustments | null;
  selections?: Selection[] | null;
  /** Tamanhos das combinações de um sistema, ex.: [2] para 2/3, [2,3] para Trixie. */
  systemSizes?: number[] | null;
  /** Data/hora da aposta (ISO 8601). */
  placedAt: string;
  eventAt?: string | null;
  closingOdds?: number | null;
  /** Probabilidade estimada em % (0–100). */
  probability?: number | null;
}

/** Aposta já avaliada: lucro e resultado calculados. */
export interface EvaluatedBet<B extends CalcBet = CalcBet> {
  bet: B;
  profit: number;
  outcome: BetOutcome;
}

export type TransactionType = 'deposit' | 'withdrawal';
export interface Transaction {
  type: TransactionType;
  amount: number;
  date: string;
}
