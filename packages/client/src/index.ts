import type {
  BetFilters,
  BetAdjustments,
  BetOutcome,
  BetStatus,
  BetType,
  CalendarMonth,
  CalculatorName,
  EquityPoint,
  GroupRow,
  OptimizerResult,
  RisingResult,
  Selection,
  StakeRule,
  Stats,
} from '@stakeforge/core';

export type { BetFilters } from '@stakeforge/core';

// ---------- DTOs ----------
export interface Bet {
  id: number;
  bankrollId: number;
  type: BetType;
  status: BetStatus;
  event: string;
  sportId: number | null;
  competitionId: number | null;
  bookmakerId: number | null;
  tipsterId: number | null;
  categoryId: number | null;
  betTypeId: number | null;
  methodId: number | null;
  odds: number;
  closingOdds: number | null;
  stake: number;
  commission: number;
  adjustments?: BetAdjustments | null;
  cashoutValue: number | null;
  freeBet: boolean;
  live: boolean;
  probability: number | null;
  comment: string | null;
  placedAt: string;
  eventAt: string | null;
  selections: Selection[] | null;
  systemSizes: number[] | null;
  systemLabel: string | null;
  profit: number;
  outcome: BetOutcome;
  createdAt: string;
  updatedAt: string;
}

export type BetInput = Partial<
  Omit<Bet, 'id' | 'bankrollId' | 'profit' | 'outcome' | 'createdAt' | 'updatedAt'>
> & { stake: number };
export type BetPatch = Partial<BetInput> & { bankrollId?: number };

export interface BankrollSummary {
  betCount: number;
  pendingCount: number;
  betSlots?: number;
  profit: number;
  roi: number | null;
  progression: number | null;
  currentCapital: number;
  hitRate: number | null;
  averageOdds: number | null;
  /** Valor de 1 unidade em moeda (resolve "% da banca"). */
  unitValue: number;
}

export interface Bankroll {
  id: number;
  name: string;
  currency: string;
  initialBankroll: number;
  oddsFormat: Settings['oddsFormat'];
  initialCapitalByBookmaker: { bookmakerId: number; amount: number }[] | null;
  startDate: string | null;
  description: string | null;
  unitMode: 'fixed' | 'percent';
  unitValue: number;
  stakeLimitPct: number | null;
  archived: boolean;
  defaultForm: Record<string, unknown> | null;
  display: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
  summary: BankrollSummary;
}
export type BankrollInput = Partial<
  Omit<Bankroll, 'id' | 'createdAt' | 'updatedAt' | 'summary'>
> & {
  name: string;
};

export interface Transaction {
  id: number;
  bankrollId: number;
  type: 'deposit' | 'withdrawal';
  amount: number;
  date: string;
  note: string | null;
  bookmakerId?: number | null;
}

export type TransactionInput = Pick<Transaction, 'type' | 'amount'> &
  Partial<Pick<Transaction, 'date' | 'note' | 'bookmakerId'>>;

export interface Lookup {
  id: number;
  name: string;
  color: string | null;
  betCount: number;
  commission?: number;
  sportId?: number | null;
  website?: string | null;
}
export type LookupKind =
  'sports' | 'competitions' | 'bookmakers' | 'tipsters' | 'categories' | 'bet-types' | 'methods';
export type LookupInput = {
  name: string;
  color?: string | null;
  commission?: number;
  sportId?: number | null;
  website?: string | null;
};

export interface Page<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}
export interface MonthTotal {
  month: string;
  bets: number;
  profit: number;
  staked: number;
}
export interface DayTotal {
  day: string;
  profit: number;
}
export interface BetPage extends Page<Bet> {
  months: MonthTotal[];
  days: DayTotal[];
  transactions?: Transaction[];
  transactionCount?: number;
}

export interface BankrollStats extends Stats {
  currency: string;
  filtered: boolean;
}

export interface BalanceSheet {
  id: number;
  name: string;
  baseCurrency: string | null;
  rates: Record<string, number> | null;
  bankrollIds: number[];
  currencies: string[];
  mode: 'single' | 'converted' | 'mixed';
  currency: string | null;
}
export interface BalanceSheetGroup {
  currency: string | null;
  stats: Stats;
  curve: EquityPoint[];
}
export interface BalanceSheetStats {
  id: number;
  name: string;
  mode: BalanceSheet['mode'];
  currency: string | null;
  currencies: string[];
  missingRates: string[];
  filtered: boolean;
  consolidated: BalanceSheetGroup | null;
  byCurrency: (BalanceSheetGroup & { currency: string })[];
  bankrolls: { id: number; name: string; currency: string; rate: number | null; stats: Stats }[];
}

export type AnalyzerDimension =
  | 'all'
  | 'period'
  | 'sport'
  | 'competition'
  | 'tipster'
  | 'bookmaker'
  | 'category'
  | 'betType'
  | 'market'
  | 'method'
  | 'bankroll';
export interface AnalyzerResult {
  source: { kind: 'bankroll' | 'balanceSheet'; id: number; name: string; currency: string | null };
  dimension: AnalyzerDimension;
  filtered: boolean;
  total: number;
  stats?: Stats;
  tables?: Record<string, GroupRow[]>;
  rows?: GroupRow[];
}
export type AnalyzerSource = { bankrollId: number } | { balanceSheetId: number };

export interface SimulateInput {
  source:
    | {
        kind: 'random';
        bets: number;
        odds: number;
        maxOdds?: number;
        winRate: number;
        currency?: string;
      }
    | { kind: 'bankroll'; bankrollId: number; bets?: number; replay?: boolean };
  initialBankroll?: number;
  stakeMode?: 'fixed' | 'percent' | 'kelly';
  baseStake?: number;
  onWin?: StakeRule | null;
  onLoss?: StakeRule | null;
  resetOnWin?: boolean;
  resetOnLoss?: boolean;
  kellyMultiplier?: number;
  minStake?: number | null;
  maxStake?: number | null;
  stopOnBust?: boolean;
  simulations?: number;
  seed?: number | null;
}
export interface SimulateResult extends OptimizerResult {
  currency: string;
  initialBankroll: number;
  baseline?: { profit: number; staked: number; curve: number[] };
}

export interface RisingStepInput {
  odds: number;
  stake?: number;
  status?: 'pending' | 'won' | 'lost';
  label?: string;
}
export interface Rising {
  id: number;
  name: string;
  currency: string;
  initialStake: number;
  goal?: number | null;
  steps: RisingStepInput[];
  result: RisingResult;
}
export type RisingInput = Pick<Rising, 'name' | 'initialStake' | 'steps' | 'goal'> & {
  currency?: string;
};

export interface Settings {
  language: 'pt-BR' | 'en';
  timeZone: string;
  oddsFormat: 'decimal' | 'fractional' | 'american';
  defaultCurrency: string;
  theme: 'dark' | 'light';
  dateFormat: 'dd/MM/yyyy' | 'MM/dd/yyyy' | 'yyyy-MM-dd';
  numberFormat: 'pt-BR' | 'en-US';
  voidBreaksStreak: boolean;
}

export interface ApiKey {
  id: number;
  name: string;
  prefix: string;
  scopes: ('read' | 'write')[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}
export interface Webhook {
  id: number;
  url: string;
  events: string[];
  secret: string;
  active: boolean;
  createdAt: string;
}
export interface WebhookDelivery {
  id: number;
  webhookId: number;
  event: string;
  payload: string;
  attempt: number;
  statusCode: number | null;
  success: boolean;
  error: string | null;
  createdAt: string;
}

export interface ImportInput {
  filename?: string;
  format?: 'csv' | 'xlsx';
  content?: string;
  contentBase64?: string;
  mapping?: Record<string, string>;
  dateOrder?: 'auto' | 'dmy' | 'mdy' | 'iso';
  dryRun?: boolean;
}
export interface ImportResult {
  bankrollId: number;
  headers: string[];
  mapping: Record<string, string>;
  missingFields: string[];
  fields: { field: string; label: string; required: boolean }[];
  totalRows: number;
  validRows: number;
  errors: { row: number; message: string }[];
  errorCount: number;
  preview: Record<string, unknown>[];
  dryRun: boolean;
  imported: number;
  created?: Record<string, number>;
}

export type BulkInput =
  | { action: 'create'; bets: (BetInput & { bankrollId: number })[] }
  | { action: 'update'; ids: number[]; patch: BetPatch }
  | { action: 'settle'; ids: number[]; status: BetStatus; cashoutValue?: number }
  | { action: 'delete'; ids: number[] };

export interface PageParams {
  page?: number;
  limit?: number;
  sort?: string;
  order?: 'asc' | 'desc';
}

/** Erro da API no formato padronizado { error: { code, message, details } }. */
export class StakeForgeError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: unknown,
  ) {
    super(message);
    this.name = 'StakeForgeError';
  }
}

export interface ClientOptions {
  /** URL base do servidor, ex.: "http://localhost:4317". Vazio = mesma origem. */
  baseUrl?: string;
  /** Chave de API (header X-API-Key). Dispensável a partir de localhost. */
  apiKey?: string;
  fetch?: typeof fetch;
}

type Query = Record<string, unknown>;

function toQuery(params: Query | undefined): string {
  if (!params) return '';
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) {
      if (v.length) q.set(k, v.join(','));
    } else q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : '';
}

/** Cliente TypeScript da API do StakeForge. */
export class StakeForgeClient {
  private base: string;
  private apiKey?: string;
  private fetchImpl: typeof fetch;

  constructor(options: ClientOptions = {}) {
    this.base = (options.baseUrl ?? '').replace(/\/$/, '') + '/api/v1';
    this.apiKey = options.apiKey;
    this.fetchImpl = options.fetch ?? ((...args) => fetch(...args));
  }

  /** URL absoluta de um caminho da API (útil para downloads). */
  url(path: string, query?: Query): string {
    return this.base + path + toQuery(query);
  }

  async raw(
    method: string,
    path: string,
    body?: unknown,
    init: RequestInit = {},
  ): Promise<Response> {
    const headers = new Headers(init.headers);
    if (this.apiKey) headers.set('x-api-key', this.apiKey);
    let payload: BodyInit | undefined;
    if (body instanceof Blob || body instanceof ArrayBuffer || body instanceof Uint8Array) {
      headers.set('content-type', 'application/octet-stream');
      payload = body as BodyInit;
    } else if (body !== undefined) {
      headers.set('content-type', 'application/json');
      payload = JSON.stringify(body);
    }
    const res = await this.fetchImpl(this.base + path, { ...init, method, headers, body: payload });
    if (!res.ok) {
      let code = 'internal_error';
      let message = `HTTP ${res.status}`;
      let details: unknown = null;
      try {
        const json = (await res.json()) as {
          error?: { code: string; message: string; details: unknown };
        };
        if (json.error) ({ code, message, details } = json.error);
      } catch {
        /* corpo não-JSON */
      }
      throw new StakeForgeError(res.status, code, message, details);
    }
    return res;
  }

  private async json<T>(
    method: string,
    path: string,
    body?: unknown,
    init?: RequestInit,
  ): Promise<T> {
    const res = await this.raw(method, path, body, init);
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  // ---------- bankrolls ----------
  bankrolls = {
    list: (archived: 'true' | 'false' | 'all' = 'all') =>
      this.json<{ data: Bankroll[]; total: number }>('GET', '/bankrolls' + toQuery({ archived })),
    get: (id: number) => this.json<Bankroll>('GET', `/bankrolls/${id}`),
    create: (input: BankrollInput) => this.json<Bankroll>('POST', '/bankrolls', input),
    update: (id: number, patch: Partial<BankrollInput>) =>
      this.json<Bankroll>('PATCH', `/bankrolls/${id}`, patch),
    remove: (id: number) => this.json<void>('DELETE', `/bankrolls/${id}`),
    duplicate: (id: number, options: { name?: string; withBets?: boolean } = {}) =>
      this.json<Bankroll>('POST', `/bankrolls/${id}/duplicate`, options),
    stats: (id: number, filters?: BetFilters) =>
      this.json<BankrollStats>('GET', `/bankrolls/${id}/stats` + toQuery(filters as Query)),
    equityCurve: (id: number, filters?: BetFilters, points?: number) =>
      this.json<{
        currency: string;
        initialBankroll: number;
        total: number;
        points: EquityPoint[];
      }>('GET', `/bankrolls/${id}/equity-curve` + toQuery({ ...filters, points })),
    calendar: (id: number, month: string, filters?: BetFilters) =>
      this.json<CalendarMonth & { currency: string }>(
        'GET',
        `/bankrolls/${id}/calendar` + toQuery({ ...filters, month }),
      ),
    exportUrl: (id: number, format: 'csv' | 'xlsx', filters?: BetFilters) =>
      this.url(`/bankrolls/${id}/export`, { ...filters, format }),
    import: (id: number, input: ImportInput) =>
      this.json<ImportResult>('POST', `/bankrolls/${id}/import`, input),
  };

  // ---------- apostas ----------
  bets = {
    list: (
      bankrollId: number,
      params: BetFilters & PageParams & { includeTransactions?: boolean } = {},
    ) => this.json<BetPage>('GET', `/bankrolls/${bankrollId}/bets` + toQuery(params as Query)),
    listAll: (
      params: BetFilters & PageParams & { bankrollId?: number[]; balanceSheetId?: number } = {},
    ) => this.json<Page<Bet>>('GET', '/bets' + toQuery(params as Query)),
    get: (id: number) => this.json<Bet>('GET', `/bets/${id}`),
    create: (bankrollId: number, input: BetInput, idempotencyKey?: string) =>
      this.json<Bet>(
        'POST',
        `/bankrolls/${bankrollId}/bets`,
        input,
        idempotencyKey ? { headers: { 'idempotency-key': idempotencyKey } } : undefined,
      ),
    update: (id: number, patch: BetPatch) => this.json<Bet>('PATCH', `/bets/${id}`, patch),
    settle: (id: number, status: BetStatus, cashoutValue?: number) =>
      this.json<Bet>('PATCH', `/bets/${id}`, {
        status,
        ...(cashoutValue !== undefined ? { cashoutValue } : {}),
      }),
    remove: (id: number) => this.json<void>('DELETE', `/bets/${id}`),
    duplicate: (id: number) => this.json<Bet>('POST', `/bets/${id}/duplicate`, {}),
    bulk: (input: BulkInput) =>
      this.json<{ action: string; count: number; data: Bet[] }>('POST', '/bets/bulk', input),
  };

  // ---------- transações ----------
  transactions = {
    list: (bankrollId: number, params: PageParams = {}) =>
      this.json<Page<Transaction>>(
        'GET',
        `/bankrolls/${bankrollId}/transactions` + toQuery(params as Query),
      ),
    create: (bankrollId: number, input: TransactionInput) =>
      this.json<Transaction>('POST', `/bankrolls/${bankrollId}/transactions`, input),
    update: (bankrollId: number, id: number, input: Partial<TransactionInput>) =>
      this.json<Transaction>('PATCH', `/bankrolls/${bankrollId}/transactions/${id}`, input),
    remove: (bankrollId: number, id: number) =>
      this.json<void>('DELETE', `/bankrolls/${bankrollId}/transactions/${id}`),
  };

  // ---------- cadastros ----------
  lookups = {
    list: (kind: LookupKind) => this.json<Page<Lookup>>('GET', `/${kind}`),
    create: (kind: LookupKind, input: LookupInput) => this.json<Lookup>('POST', `/${kind}`, input),
    update: (kind: LookupKind, id: number, patch: Partial<LookupInput>) =>
      this.json<Lookup>('PATCH', `/${kind}/${id}`, patch),
    remove: (
      kind: LookupKind,
      id: number,
      options: { reassignTo?: number; force?: boolean } = {},
    ) =>
      this.json<void>(
        'DELETE',
        `/${kind}/${id}` +
          toQuery({ reassignTo: options.reassignTo, force: options.force ? 'true' : undefined }),
      ),
  };

  // ---------- balanços ----------
  balanceSheets = {
    list: () => this.json<{ data: BalanceSheet[]; total: number }>('GET', '/balancesheets'),
    get: (id: number) => this.json<BalanceSheet>('GET', `/balancesheets/${id}`),
    create: (input: {
      name: string;
      bankrollIds: number[];
      baseCurrency?: string | null;
      rates?: Record<string, number> | null;
    }) => this.json<BalanceSheet>('POST', '/balancesheets', input),
    update: (
      id: number,
      patch: Partial<{
        name: string;
        bankrollIds: number[];
        baseCurrency: string | null;
        rates: Record<string, number> | null;
      }>,
    ) => this.json<BalanceSheet>('PATCH', `/balancesheets/${id}`, patch),
    remove: (id: number) => this.json<void>('DELETE', `/balancesheets/${id}`),
    stats: (id: number, filters?: BetFilters) =>
      this.json<BalanceSheetStats>('GET', `/balancesheets/${id}/stats` + toQuery(filters as Query)),
  };

  // ---------- analyzer e ferramentas ----------
  analyzer = (source: AnalyzerSource, dimension: AnalyzerDimension = 'all', filters?: BetFilters) =>
    this.json<AnalyzerResult>('GET', '/analyzer' + toQuery({ ...source, dimension, ...filters }));

  optimizer = {
    simulate: (input: SimulateInput) =>
      this.json<SimulateResult>('POST', '/optimizer/simulate', input),
  };

  calculator = <T = Record<string, unknown>>(
    name: CalculatorName,
    input: Record<string, unknown>,
  ) =>
    this.json<{ name: string; input: unknown; result: T }>('POST', `/calculators/${name}`, input);

  risings = {
    list: () => this.json<{ data: Rising[]; total: number }>('GET', '/risings'),
    example: () => this.json<Omit<Rising, 'id' | 'currency'>>('GET', '/risings/example'),
    create: (input: RisingInput) => this.json<Rising>('POST', '/risings', input),
    update: (id: number, patch: Partial<RisingInput>) =>
      this.json<Rising>('PATCH', `/risings/${id}`, patch),
    restart: (id: number) => this.json<Rising>('POST', `/risings/${id}/restart`, {}),
    remove: (id: number) => this.json<void>('DELETE', `/risings/${id}`),
  };

  // ---------- configurações, chaves, webhooks, backup ----------
  settings = {
    get: () => this.json<Settings>('GET', '/settings'),
    update: (patch: Partial<Settings>) => this.json<Settings>('PATCH', '/settings', patch),
  };

  apiKeys = {
    list: () => this.json<{ data: ApiKey[]; total: number }>('GET', '/api-keys'),
    create: (input: { name: string; scopes: ('read' | 'write')[] }) =>
      this.json<ApiKey & { key: string }>('POST', '/api-keys', input),
    revoke: (id: number) => this.json<void>('DELETE', `/api-keys/${id}`),
  };

  webhooks = {
    list: () => this.json<{ data: Webhook[]; total: number; events: string[] }>('GET', '/webhooks'),
    create: (input: { url: string; events: string[]; secret?: string; active?: boolean }) =>
      this.json<Webhook>('POST', '/webhooks', input),
    update: (id: number, patch: Partial<{ url: string; events: string[]; active: boolean }>) =>
      this.json<Webhook>('PATCH', `/webhooks/${id}`, patch),
    remove: (id: number) => this.json<void>('DELETE', `/webhooks/${id}`),
    deliveries: (id: number, params: PageParams = {}) =>
      this.json<Page<WebhookDelivery>>(
        'GET',
        `/webhooks/${id}/deliveries` + toQuery(params as Query),
      ),
    test: (id: number) =>
      this.json<{ success: boolean; statusCode: number | null; error: string | null }>(
        'POST',
        `/webhooks/${id}/test`,
        {},
      ),
  };

  backup = {
    json: () => this.json<Record<string, unknown>>('GET', '/backup'),
    dbUrl: () => this.url('/backup/db'),
    restore: (backup: unknown) =>
      this.json<{ restored: Record<string, number> }>('POST', '/restore', backup),
    restoreDb: (file: Blob | ArrayBuffer) =>
      this.json<{ restored: boolean }>('POST', '/restore/db', file),
    wipe: () => this.json<{ wiped: boolean }>('POST', '/data/wipe', { confirm: 'APAGAR TUDO' }),
  };

  meta = () =>
    this.json<{ name: string; version: string; bankrolls: number; bets: number }>('GET', '/meta');
}
