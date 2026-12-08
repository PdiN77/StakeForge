import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import type { BetAdjustments, Selection } from '@stakeforge/core';

const id = () => integer('id').primaryKey({ autoIncrement: true });
const createdAt = () =>
  text('created_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`);

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).notNull(),
});

export const sports = sqliteTable('sports', {
  id: id(),
  name: text('name').notNull().unique(),
  color: text('color'),
  createdAt: createdAt(),
});

export const competitions = sqliteTable('competitions', {
  id: id(),
  name: text('name').notNull(),
  sportId: integer('sport_id').references(() => sports.id, { onDelete: 'set null' }),
  color: text('color'),
  createdAt: createdAt(),
});

export const bookmakers = sqliteTable('bookmakers', {
  id: id(),
  name: text('name').notNull().unique(),
  commission: real('commission').notNull().default(0),
  color: text('color'),
  createdAt: createdAt(),
});

export const tipsters = sqliteTable('tipsters', {
  id: id(),
  name: text('name').notNull().unique(),
  color: text('color'),
  website: text('website'),
  createdAt: createdAt(),
});

export const categories = sqliteTable('categories', {
  id: id(),
  name: text('name').notNull().unique(),
  color: text('color'),
  createdAt: createdAt(),
});

export const betTypes = sqliteTable('bet_types', {
  id: id(),
  name: text('name').notNull().unique(),
  color: text('color'),
  createdAt: createdAt(),
});

export const methods = sqliteTable('methods', {
  id: id(),
  name: text('name').notNull().unique(),
  color: text('color'),
  createdAt: createdAt(),
});

export const bankrolls = sqliteTable('bankrolls', {
  id: id(),
  name: text('name').notNull(),
  currency: text('currency').notNull().default('BRL'),
  initialBankroll: real('initial_bankroll').notNull().default(0),
  oddsFormat: text('odds_format', { enum: ['decimal', 'american', 'fractional'] })
    .notNull()
    .default('decimal'),
  initialCapitalByBookmaker: text('initial_capital_by_bookmaker', { mode: 'json' }).$type<
    { bookmakerId: number; amount: number }[]
  >(),
  startDate: text('start_date'),
  description: text('description'),
  unitMode: text('unit_mode', { enum: ['fixed', 'percent'] })
    .notNull()
    .default('fixed'),
  unitValue: real('unit_value').notNull().default(0),
  stakeLimitPct: real('stake_limit_pct'),
  archived: integer('archived', { mode: 'boolean' }).notNull().default(false),
  defaultForm: text('default_form', { mode: 'json' }).$type<Record<string, unknown>>(),
  display: text('display', { mode: 'json' }).$type<Record<string, unknown>>(),
  createdAt: createdAt(),
  updatedAt: createdAt(),
});

export const bets = sqliteTable(
  'bets',
  {
    id: id(),
    bankrollId: integer('bankroll_id')
      .notNull()
      .references(() => bankrolls.id, { onDelete: 'cascade' }),
    type: text('type', { enum: ['single', 'multiple', 'system'] })
      .notNull()
      .default('single'),
    status: text('status', {
      enum: ['pending', 'won', 'lost', 'void', 'half_won', 'half_lost', 'cashout', 'cancelled'],
    })
      .notNull()
      .default('pending'),
    event: text('event').notNull().default(''),
    sportId: integer('sport_id').references(() => sports.id, { onDelete: 'set null' }),
    competitionId: integer('competition_id').references(() => competitions.id, {
      onDelete: 'set null',
    }),
    bookmakerId: integer('bookmaker_id').references(() => bookmakers.id, { onDelete: 'set null' }),
    tipsterId: integer('tipster_id').references(() => tipsters.id, { onDelete: 'set null' }),
    categoryId: integer('category_id').references(() => categories.id, { onDelete: 'set null' }),
    betTypeId: integer('bet_type_id').references(() => betTypes.id, { onDelete: 'set null' }),
    methodId: integer('method_id').references(() => methods.id, { onDelete: 'set null' }),
    odds: real('odds').notNull(),
    closingOdds: real('closing_odds'),
    stake: real('stake').notNull(),
    commission: real('commission').notNull().default(0),
    adjustments: text('adjustments', { mode: 'json' }).$type<BetAdjustments>(),
    cashoutValue: real('cashout_value'),
    freeBet: integer('free_bet', { mode: 'boolean' }).notNull().default(false),
    live: integer('live', { mode: 'boolean' }).notNull().default(false),
    probability: real('probability'),
    comment: text('comment'),
    placedAt: text('placed_at').notNull(),
    eventAt: text('event_at'),
    selections: text('selections', { mode: 'json' }).$type<Selection[]>(),
    systemSizes: text('system_sizes', { mode: 'json' }).$type<number[]>(),
    systemLabel: text('system_label'),
    profit: real('profit').notNull().default(0),
    outcome: text('outcome').notNull().default('pending'),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [index('bets_bankroll_placed_idx').on(t.bankrollId, t.placedAt)],
);

export const transactions = sqliteTable(
  'transactions',
  {
    id: id(),
    bankrollId: integer('bankroll_id')
      .notNull()
      .references(() => bankrolls.id, { onDelete: 'cascade' }),
    type: text('type', { enum: ['deposit', 'withdrawal'] }).notNull(),
    amount: real('amount').notNull(),
    date: text('date').notNull(),
    note: text('note'),
    bookmakerId: integer('bookmaker_id').references(() => bookmakers.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('transactions_bankroll_idx').on(t.bankrollId)],
);

export const balanceSheets = sqliteTable('balance_sheets', {
  id: id(),
  name: text('name').notNull(),
  baseCurrency: text('base_currency'),
  rates: text('rates', { mode: 'json' }).$type<Record<string, number>>(),
  createdAt: createdAt(),
});

export const balanceSheetBankrolls = sqliteTable(
  'balance_sheet_bankrolls',
  {
    balanceSheetId: integer('balance_sheet_id')
      .notNull()
      .references(() => balanceSheets.id, { onDelete: 'cascade' }),
    bankrollId: integer('bankroll_id')
      .notNull()
      .references(() => bankrolls.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.balanceSheetId, t.bankrollId] })],
);

export const risings = sqliteTable('risings', {
  id: id(),
  name: text('name').notNull(),
  currency: text('currency').notNull().default('BRL'),
  initialStake: real('initial_stake').notNull(),
  goal: real('goal'),
  steps: text('steps', { mode: 'json' })
    .$type<
      { odds: number; stake?: number; status?: 'pending' | 'won' | 'lost'; label?: string }[]
    >()
    .notNull(),
  createdAt: createdAt(),
});

export const apiKeys = sqliteTable(
  'api_keys',
  {
    id: id(),
    name: text('name').notNull(),
    prefix: text('prefix').notNull(),
    hash: text('hash').notNull(),
    scopes: text('scopes', { mode: 'json' }).$type<('read' | 'write')[]>().notNull(),
    lastUsedAt: text('last_used_at'),
    revokedAt: text('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('api_keys_hash_idx').on(t.hash)],
);

export const webhooks = sqliteTable('webhooks', {
  id: id(),
  url: text('url').notNull(),
  events: text('events', { mode: 'json' }).$type<string[]>().notNull(),
  secret: text('secret').notNull(),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: createdAt(),
});

export const webhookDeliveries = sqliteTable(
  'webhook_deliveries',
  {
    id: id(),
    webhookId: integer('webhook_id')
      .notNull()
      .references(() => webhooks.id, { onDelete: 'cascade' }),
    event: text('event').notNull(),
    payload: text('payload').notNull(),
    attempt: integer('attempt').notNull(),
    statusCode: integer('status_code'),
    success: integer('success', { mode: 'boolean' }).notNull(),
    error: text('error'),
    createdAt: createdAt(),
  },
  (t) => [index('webhook_deliveries_webhook_idx').on(t.webhookId)],
);

export const idempotencyKeys = sqliteTable('idempotency_keys', {
  key: text('key').primaryKey(),
  statusCode: integer('status_code').notNull(),
  response: text('response').notNull(),
  createdAt: createdAt(),
});

/** Tabelas na ordem de inserção segura (pais antes de filhos). Usado em backup/restore. */
export const TABLES = {
  settings,
  sports,
  competitions,
  bookmakers,
  tipsters,
  categories,
  betTypes,
  methods,
  bankrolls,
  bets,
  transactions,
  balanceSheets,
  balanceSheetBankrolls,
  risings,
  apiKeys,
  webhooks,
  webhookDeliveries,
} as const;
