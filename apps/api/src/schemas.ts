import { BET_STATUSES, BET_TYPES, type BetFilters } from '@stakeforge/core';
import { z } from 'zod';

const csv = <T extends z.ZodTypeAny>(item: T) =>
  z
    .preprocess(
      (v) => (typeof v === 'string' ? v.split(',').filter((s) => s !== '') : v),
      z.array(item),
    )
    .optional();

const bool = z
  .preprocess(
    (v) => (v === 'true' || v === '1' ? true : v === 'false' || v === '0' ? false : v),
    z.boolean(),
  )
  .optional();

const ids = csv(z.coerce.number().int().positive());
const num = z.coerce.number().optional();
const dateLike = z
  .string()
  .refine((s) => !Number.isNaN(Date.parse(s)), 'Data inválida.')
  .optional();

export const idParam = z.object({ id: z.coerce.number().int().positive() });

/** Filtros aceitos por todos os endpoints de leitura (os mesmos da UI). Listas separadas por vírgula. */
export const filtersQuery = z.object({
  from: dateLike.describe('Data da aposta, início (ISO ou YYYY-MM-DD)'),
  to: dateLike.describe('Data da aposta, fim (ISO ou YYYY-MM-DD)'),
  eventFrom: dateLike,
  eventTo: dateLike,
  day: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe('Dia exato (YYYY-MM-DD) no fuso configurado'),
  search: z.string().optional(),
  status: csv(z.enum(BET_STATUSES as [string, ...string[]])),
  type: csv(z.enum(BET_TYPES as [string, ...string[]])),
  sportId: ids,
  competitionId: ids,
  bookmakerId: ids,
  tipsterId: ids,
  categoryId: ids,
  betTypeId: ids,
  methodId: ids,
  oddsMin: num,
  oddsMax: num,
  stakeMin: num,
  stakeMax: num,
  evMin: num,
  evMax: num,
  live: bool,
  freeBet: bool,
  transactionType: csv(z.enum(['deposit', 'withdrawal'])),
  timeZone: z.string().optional(),
});

export function toFilters(q: z.infer<typeof filtersQuery>, timeZone: string): BetFilters {
  const criteria = Object.fromEntries(
    Object.entries(q).filter(([name]) => Object.hasOwn(filtersQuery.shape, name)),
  ) as BetFilters;
  return { ...criteria, timeZone: q.timeZone ?? timeZone };
}

export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(500).default(50),
  sort: z.string().optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
});

const isoDate = z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'Data inválida.');
const nullableId = z.number().int().positive().nullable().optional();

export const selectionSchema = z.object({
  event: z.string().max(300).optional(),
  competition: z.string().max(200).optional(),
  market: z.string().max(200).optional(),
  sportId: nullableId,
  categoryId: nullableId,
  competitionId: nullableId,
  betTypeId: nullableId,
  closingOdds: z.number().gt(1).nullable().optional(),
  probability: z.number().gt(0).lte(100).nullable().optional(),
  odds: z.number().gt(1, 'A odd deve ser maior que 1.'),
  status: z
    .enum(['pending', 'won', 'lost', 'void', 'half_won', 'half_lost', 'cancelled'])
    .default('pending'),
});

export const betBody = z.object({
  type: z.enum(['single', 'multiple', 'system']).default('single'),
  status: z
    .enum(['pending', 'won', 'lost', 'void', 'half_won', 'half_lost', 'cashout', 'cancelled'])
    .default('pending'),
  event: z.string().max(500).default(''),
  sportId: nullableId,
  competitionId: nullableId,
  bookmakerId: nullableId,
  tipsterId: nullableId,
  categoryId: nullableId,
  betTypeId: nullableId,
  methodId: nullableId,
  odds: z.number().gt(1, 'A odd deve ser maior que 1.').optional(),
  closingOdds: z.number().gt(1).nullable().optional(),
  stake: z.number().gt(0, 'O valor apostado deve ser maior que zero.'),
  commission: z.number().min(0).max(100).optional(),
  adjustments: z
    .object({
      side: z.enum(['simple', 'back', 'lay']).optional(),
      commissionAmount: z.number().min(0).optional(),
      commissionBasis: z.enum(['stake', 'return', 'profit']).optional(),
      winBonus: z.number().min(0).optional(),
      eachWayReturn: z.number().min(0).optional(),
    })
    .nullable()
    .optional(),
  cashoutValue: z.number().min(0).nullable().optional(),
  freeBet: z.boolean().default(false),
  live: z.boolean().default(false),
  probability: z.number().gt(0).lte(100).nullable().optional(),
  comment: z.string().max(2000).nullable().optional(),
  placedAt: isoDate.optional(),
  eventAt: isoDate.nullable().optional(),
  selections: z.array(selectionSchema).max(20).nullable().optional(),
  systemSizes: z.array(z.number().int().positive()).max(20).nullable().optional(),
  systemLabel: z.string().max(40).nullable().optional(),
});
export type BetBody = z.infer<typeof betBody>;

export const betPatch = betBody
  .partial()
  .extend({ bankrollId: z.number().int().positive().optional() });
export type BetPatch = z.infer<typeof betPatch>;

export const bulkBody = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create'),
    bets: z
      .array(betBody.extend({ bankrollId: z.number().int().positive() }))
      .min(1)
      .max(5000),
  }),
  z.object({
    action: z.literal('update'),
    ids: z.array(z.number().int().positive()).min(1).max(5000),
    patch: betPatch,
  }),
  z.object({
    action: z.literal('settle'),
    ids: z.array(z.number().int().positive()).min(1).max(5000),
    status: z.enum([
      'pending',
      'won',
      'lost',
      'void',
      'half_won',
      'half_lost',
      'cashout',
      'cancelled',
    ]),
    cashoutValue: z.number().min(0).optional(),
  }),
  z.object({
    action: z.literal('delete'),
    ids: z.array(z.number().int().positive()).min(1).max(5000),
  }),
]);

export const bankrollBody = z.object({
  name: z.string().trim().min(1, 'Informe o nome.').max(120),
  currency: z.string().trim().min(1).max(8).default('BRL'),
  initialBankroll: z.number().min(0).default(0),
  oddsFormat: z.enum(['decimal', 'american', 'fractional']).default('decimal'),
  initialCapitalByBookmaker: z
    .array(z.object({ bookmakerId: z.number().int().positive(), amount: z.number().min(0) }))
    .max(100)
    .nullable()
    .optional(),
  startDate: isoDate.nullable().optional(),
  description: z.string().max(2000).nullable().optional(),
  unitMode: z.enum(['fixed', 'percent']).default('fixed'),
  unitValue: z.number().min(0).default(0),
  stakeLimitPct: z.number().gt(0).lte(100).nullable().optional(),
  archived: z.boolean().optional(),
  defaultForm: z.record(z.unknown()).nullable().optional(),
  display: z.record(z.unknown()).nullable().optional(),
});

export const transactionBody = z.object({
  type: z.enum(['deposit', 'withdrawal']),
  amount: z.number().gt(0, 'O valor deve ser maior que zero.'),
  date: isoDate.optional(),
  note: z.string().max(500).nullable().optional(),
  bookmakerId: nullableId,
});

export const balanceSheetBody = z.object({
  name: z.string().trim().min(1, 'Informe o nome.').max(120),
  bankrollIds: z.array(z.number().int().positive()).min(1, 'Selecione ao menos um bankroll.'),
  baseCurrency: z.string().max(8).nullable().optional(),
  rates: z.record(z.number().gt(0)).nullable().optional(),
});

export const risingBody = z.object({
  name: z.string().trim().min(1, 'Informe o nome.').max(120),
  currency: z.string().max(8).default('BRL'),
  initialStake: z.number().gt(0),
  goal: z.number().finite().positive().nullable().optional(),
  steps: z
    .array(
      z.object({
        odds: z.number().gt(1, 'A odd deve ser maior que 1.'),
        stake: z.number().finite().positive().optional(),
        status: z.enum(['pending', 'won', 'lost']).default('pending'),
        label: z.string().max(200).optional(),
      }),
    )
    .min(1)
    .max(50),
});

export const settingsBody = z
  .object({
    language: z.enum(['pt-BR', 'en']),
    timeZone: z.string().refine((tz) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, 'Fuso horário inválido.'),
    oddsFormat: z.enum(['decimal', 'fractional', 'american']),
    defaultCurrency: z.string().min(1).max(8),
    theme: z.enum(['dark', 'light']),
    dateFormat: z.enum(['dd/MM/yyyy', 'MM/dd/yyyy', 'yyyy-MM-dd']),
    numberFormat: z.enum(['pt-BR', 'en-US']),
    voidBreaksStreak: z.boolean(),
  })
  .partial();

export const errorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string(), details: z.unknown().nullable() }),
});
