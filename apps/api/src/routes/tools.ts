import {
  CALCULATORS,
  CALCULATOR_NAMES,
  CalculatorError,
  computeRising,
  isSettledOutcome,
  simulate,
  type SampleOutcome,
} from '@stakeforge/core';
import { betFilter, hasActiveFilters, RISING_EXAMPLE } from '@stakeforge/core';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { App } from '../app.js';
import { schema } from '../db/index.js';
import { notFound, unprocessable } from '../errors.js';
import { filtersQuery, idParam, risingBody, toFilters } from '../schemas.js';
import type { Ctx } from '../services.js';

const rule = z
  .object({
    op: z.enum(['mul', 'add', 'sub', 'div']),
    value: z.number(),
    base: z.enum(['last', 'base']),
  })
  .nullable()
  .optional();

const simulateBody = z.object({
  source: z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('random'),
      bets: z.number().int().min(1).max(5000),
      odds: z.number().gt(1),
      maxOdds: z.number().gt(1).optional(),
      winRate: z.number().min(0).max(1).describe('Taxa de sucesso (fração 0–1)'),
      currency: z.string().optional(),
    }),
    z.object({
      kind: z.literal('bankroll'),
      bankrollId: z.number().int().positive(),
      bets: z.number().int().min(1).max(5000).optional(),
      replay: z.boolean().optional(),
      filters: filtersQuery.optional(),
    }),
  ]),
  initialBankroll: z.number().min(0).optional(),
  stakeMode: z.enum(['fixed', 'percent', 'kelly']).default('fixed'),
  baseStake: z.number().min(0).default(10),
  onWin: rule,
  onLoss: rule,
  resetOnWin: z.boolean().default(false),
  resetOnLoss: z.boolean().default(false),
  kellyMultiplier: z.number().gt(0).max(5).optional(),
  minStake: z.number().min(0).nullable().optional(),
  maxStake: z.number().gt(0).nullable().optional(),
  stopOnBust: z.boolean().default(true),
  simulations: z.number().int().min(1).max(1000).default(1),
  seed: z.number().int().nullable().optional(),
});

const odds = z.number().gt(1, 'Cada cotação deve ser maior que 1.');
const oddsList = z.array(odds).min(2).max(20);
const CALC_SCHEMAS = {
  dutching: z.object({ total: z.number().gt(0), odds: oddsList }),
  surebet: z.object({ total: z.number().gt(0), odds: oddsList }),
  'bet-distribution': z.object({
    odds: oddsList,
    stakes: z.array(z.number().min(0)).min(2).max(20),
  }),
  hedge: z.object({ preOdds: odds, preStake: z.number().gt(0), liveOdds: odds }),
  'implied-probability': z.object({
    odds: z.union([z.number(), z.string()]),
    format: z.enum(['decimal', 'fractional', 'american']).optional(),
  }),
  'target-profit': z.object({ profit: z.number().gt(0), odds }),
  roi: z.object({ profit: z.number(), staked: z.number().gt(0) }),
  'stake-percent': z.object({ capital: z.number().min(0), percent: z.number().min(0) }),
  payout: z.object({ odds: z.array(odds).min(2).max(3) }),
  kelly: z.object({
    odds,
    probability: z.number().gt(0).lt(100),
    bankroll: z.number().min(0).optional(),
    fraction: z.number().gt(0).max(1).optional(),
  }),
  'odds-converter': z.object({
    value: z.union([z.number(), z.string()]),
    from: z.enum(['decimal', 'fractional', 'american', 'probability']),
  }),
} satisfies Record<(typeof CALCULATOR_NAMES)[number], z.ZodTypeAny>;

export function toolRoutes(app: App, ctx: Ctx) {
  app.post(
    '/optimizer/simulate',
    {
      schema: {
        tags: ['Optimizer'],
        summary: 'Simulação Monte Carlo de estratégia de stake (determinística com seed)',
        body: simulateBody,
      },
    },
    (req) => {
      const { source, initialBankroll, ...rest } = req.body;
      let currency: string;
      let initial: number;
      let coreSource: Parameters<typeof simulate>[0]['source'];
      let baseline: { profit: number; staked: number; curve: number[] } | undefined;
      if (source.kind === 'bankroll') {
        const b = ctx.bankroll(source.bankrollId);
        initial = initialBankroll ?? b.initialBankroll;
        let list = ctx.bets(b.id).filter((e) => isSettledOutcome(e.outcome) && e.bet.stake > 0);
        if (source.filters) {
          const f = toFilters(source.filters, ctx.settings().timeZone);
          if (hasActiveFilters(f)) {
            const pred = betFilter(f);
            list = list.filter((e) => pred(e.bet));
          }
        }
        if (source.replay) {
          list = list.filter((e) => e.bet.type !== 'system').reverse();
          baseline = { profit: 0, staked: 0, curve: [initial] };
          for (const entry of list) {
            baseline.profit += entry.profit;
            baseline.staked += entry.bet.stake;
            baseline.curve.push(initial + baseline.profit);
          }
        }
        if (list.length === 0 && !source.replay)
          throw unprocessable('O bankroll não tem apostas liquidadas para reamostrar.');
        const outcomes: SampleOutcome[] = list.map((e) => ({
          odds: e.bet.odds,
          factor: e.profit / e.bet.stake,
        }));
        currency = b.currency;
        coreSource = {
          kind: 'sample',
          bets: source.replay ? outcomes.length : (source.bets ?? outcomes.length),
          outcomes,
          replay: source.replay,
        };
      } else {
        if (source.maxOdds != null && source.maxOdds < source.odds)
          throw unprocessable('A cotação máxima não pode ser menor que a mínima.');
        currency = source.currency ?? ctx.settings().defaultCurrency;
        initial = initialBankroll ?? 1000;
        coreSource = {
          kind: 'random',
          bets: source.bets,
          odds: source.odds,
          maxOdds: source.maxOdds,
          winRate: source.winRate,
        };
      }
      return {
        currency,
        initialBankroll: initial,
        ...(baseline ? { baseline } : {}),
        ...simulate({ ...rest, source: coreSource, initialBankroll: initial }),
      };
    },
  );

  app.get(
    '/calculators',
    { schema: { tags: ['Calculadoras'], summary: 'Lista as calculadoras disponíveis' } },
    () => ({ data: CALCULATOR_NAMES }),
  );

  app.post(
    '/calculators/:name',
    {
      schema: {
        tags: ['Calculadoras'],
        summary: 'Executa uma calculadora',
        description: `Nomes: ${CALCULATOR_NAMES.join(', ')}.`,
        params: z.object({ name: z.string() }),
        body: z.record(z.unknown()),
      },
    },
    (req) => {
      const name = req.params.name as keyof typeof CALCULATORS;
      if (!CALCULATOR_NAMES.includes(name)) throw notFound('Calculadora');
      const parsed = CALC_SCHEMAS[name].safeParse(req.body);
      if (!parsed.success) {
        throw unprocessable(
          parsed.error.issues[0]?.message ?? 'Entrada inválida.',
          parsed.error.issues,
        );
      }
      try {
        return {
          name,
          input: parsed.data,
          result: (CALCULATORS[name] as (i: unknown) => unknown)(parsed.data),
        };
      } catch (e) {
        if (e instanceof CalculatorError) throw unprocessable(e.message);
        throw e;
      }
    },
  );

  // ---------- valores progressivos ----------
  const tag = ['Valores progressivos'];
  const dto = (r: typeof schema.risings.$inferSelect) => ({
    ...r,
    result: computeRising(r.initialStake, r.steps),
  });
  const find = (id: number) => {
    const row = ctx.db.select().from(schema.risings).where(eq(schema.risings.id, id)).get();
    if (!row) throw notFound('Progressão');
    return row;
  };
  app.get('/risings', { schema: { tags: tag, summary: 'Lista progressões' } }, () => {
    const rows = ctx.db.select().from(schema.risings).orderBy(schema.risings.id).all();
    return { data: rows.map(dto), total: rows.length };
  });
  app.get(
    '/risings/example',
    { schema: { tags: tag, summary: 'Exemplo embutido (números consistentes)' } },
    () => ({
      name: 'Exemplo',
      initialStake: RISING_EXAMPLE.initialStake,
      steps: RISING_EXAMPLE.steps,
      result: computeRising(RISING_EXAMPLE.initialStake, RISING_EXAMPLE.steps),
    }),
  );
  app.post(
    '/risings',
    { schema: { tags: tag, summary: 'Cria progressão', body: risingBody } },
    (req, reply) => {
      reply.code(201);
      return dto(ctx.db.insert(schema.risings).values(req.body).returning().get());
    },
  );
  app.get(
    '/risings/:id',
    { schema: { tags: tag, summary: 'Detalhe da progressão', params: idParam } },
    (req) => dto(find(req.params.id)),
  );
  const update = (id: number, body: Partial<z.infer<typeof risingBody>>) => {
    find(id);
    return dto(
      ctx.db.update(schema.risings).set(body).where(eq(schema.risings.id, id)).returning().get(),
    );
  };
  app.put(
    '/risings/:id',
    { schema: { tags: tag, summary: 'Substitui progressão', params: idParam, body: risingBody } },
    (req) => update(req.params.id, req.body),
  );
  app.patch(
    '/risings/:id',
    {
      schema: {
        tags: tag,
        summary: 'Edita progressão (status por passo)',
        params: idParam,
        body: risingBody.partial(),
      },
    },
    (req) => update(req.params.id, req.body),
  );
  app.post(
    '/risings/:id/restart',
    {
      schema: {
        tags: tag,
        summary: 'Reinicia a progressão (todos os passos voltam a pendente)',
        params: idParam,
      },
    },
    (req) => {
      const row = find(req.params.id);
      return update(row.id, {
        steps: row.steps.map((s) => ({ ...s, status: 'pending' as const })),
      });
    },
  );
  app.delete(
    '/risings/:id',
    { schema: { tags: tag, summary: 'Exclui progressão', params: idParam } },
    (req, reply) => {
      find(req.params.id);
      ctx.db.delete(schema.risings).where(eq(schema.risings.id, req.params.id)).run();
      reply.code(204).send();
    },
  );
}
