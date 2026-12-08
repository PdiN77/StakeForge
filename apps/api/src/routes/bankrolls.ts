import {
  betFilter,
  byPeriod,
  calendarMonth,
  computeStatsFromEvaluated,
  downsample,
  equityCurve,
  hasActiveFilters,
  periodKey,
  type BetFilters,
} from '@stakeforge/core';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { App } from '../app.js';
import { schema } from '../db/index.js';
import { badRequest, notFound } from '../errors.js';
import {
  bankrollBody,
  betBody,
  filtersQuery,
  idParam,
  pageQuery,
  toFilters,
  transactionBody,
} from '../schemas.js';
import type { BankrollRow, Ctx, Ev } from '../services.js';

const tag = ['Bankrolls'];

export function filtered(ctx: Ctx, bankrollId: number, filters: BetFilters): Ev[] {
  const all = ctx.bets(bankrollId);
  if (!hasActiveFilters(filters)) return all;
  const pred = betFilter(filters);
  return all.filter((e) => pred(e.bet));
}

export function statsFor(ctx: Ctx, bankroll: BankrollRow, bets: Ev[], isFiltered: boolean) {
  const settings = ctx.settings();
  return {
    ...computeStatsFromEvaluated(bets, {
      initialBankroll: bankroll.initialBankroll,
      transactions: ctx.transactions(bankroll.id),
      startDate: bankroll.startDate,
      voidBreaksStreak: settings.voidBreaksStreak,
      timeZone: settings.timeZone,
    }),
    currency: bankroll.currency,
    filtered: isFiltered,
  };
}

function summary(ctx: Ctx, b: BankrollRow) {
  const bets = ctx.bets(b.id);
  const s = statsFor(ctx, b, bets, false);
  return {
    ...b,
    summary: {
      betCount: s.betCount,
      pendingCount: s.pendingCount,
      betSlots: bets.reduce((sum, { bet }) => sum + (bet.selections?.length || 1), 0),
      profit: s.profit,
      roi: s.roi,
      progression: s.settledCount > 0 ? s.progression : null,
      currentCapital: s.currentCapital,
      hitRate: s.hitRate,
      averageOdds: s.averageOdds,
      unitValue:
        b.unitMode === 'percent' ? Math.round(s.currentCapital * b.unitValue) / 100 : b.unitValue,
    },
  };
}

function withAllocatedCapital(ctx: Ctx, body: Partial<z.infer<typeof bankrollBody>>) {
  const allocations = body.initialCapitalByBookmaker;
  if (!allocations?.length) return body;
  const available = new Set(
    ctx.db
      .select({ id: schema.bookmakers.id })
      .from(schema.bookmakers)
      .all()
      .map(({ id }) => id),
  );
  const ids = new Set<number>();
  for (const { bookmakerId } of allocations) {
    if (!available.has(bookmakerId) || ids.has(bookmakerId)) {
      throw badRequest('Selecione uma casa de apostas diferente para cada valor.');
    }
    ids.add(bookmakerId);
  }
  return {
    ...body,
    initialBankroll:
      allocations.reduce((sum, { amount }) => sum + Math.round(amount * 100), 0) / 100,
  };
}

const SORTS: Record<string, (e: Ev) => number | string> = {
  placedAt: (e) => e.bet.placedAt,
  eventAt: (e) => e.bet.eventAt ?? '',
  odds: (e) => e.bet.odds,
  stake: (e) => e.bet.stake,
  profit: (e) => e.profit,
  event: (e) => e.bet.event.toLowerCase(),
  status: (e) => e.bet.status,
  id: (e) => e.bet.id,
};

export function sortBets(list: Ev[], sort: string | undefined, order: 'asc' | 'desc'): Ev[] {
  const key = SORTS[sort ?? 'placedAt'] ?? SORTS.placedAt!;
  if (!sort || sort === 'placedAt') return order === 'desc' ? list : [...list].reverse();
  const dir = order === 'asc' ? 1 : -1;
  return [...list].sort((a, b) => {
    const x = key(a);
    const y = key(b);
    return x < y ? -dir : x > y ? dir : 0;
  });
}

export function bankrollRoutes(app: App, ctx: Ctx) {
  app.get(
    '/bankrolls',
    {
      schema: {
        tags: tag,
        summary: 'Lista bankrolls com resumo (ROI, progressão, pendentes)',
        querystring: z.object({ archived: z.enum(['true', 'false', 'all']).default('all') }),
      },
    },
    (req) => {
      let rows = ctx.db.select().from(schema.bankrolls).orderBy(schema.bankrolls.id).all();
      if (req.query.archived !== 'all')
        rows = rows.filter((r) => String(r.archived) === req.query.archived);
      return { data: rows.map((b) => summary(ctx, b)), total: rows.length };
    },
  );

  app.post(
    '/bankrolls',
    { schema: { tags: tag, summary: 'Cria bankroll', body: bankrollBody } },
    (req, reply) => {
      const row = ctx.db
        .insert(schema.bankrolls)
        .values({ ...req.body, ...withAllocatedCapital(ctx, req.body) })
        .returning()
        .get();
      reply.code(201);
      return summary(ctx, row);
    },
  );

  app.get(
    '/bankrolls/:id',
    { schema: { tags: tag, summary: 'Detalhe do bankroll', params: idParam } },
    (req) => summary(ctx, ctx.bankroll(req.params.id)),
  );

  const update = (id: number, body: Partial<z.infer<typeof bankrollBody>>) => {
    ctx.bankroll(id);
    // Atualizações do capital como valor único desligam a divisão, sem afetar outros PATCHes.
    const next =
      body.initialBankroll !== undefined && body.initialCapitalByBookmaker === undefined
        ? { ...body, initialCapitalByBookmaker: null }
        : body;
    const row = ctx.db
      .update(schema.bankrolls)
      .set({ ...withAllocatedCapital(ctx, next), updatedAt: new Date().toISOString() })
      .where(eq(schema.bankrolls.id, id))
      .returning()
      .get();
    const out = summary(ctx, row);
    ctx.hooks.emit('bankroll.updated', out);
    return out;
  };
  app.put(
    '/bankrolls/:id',
    { schema: { tags: tag, summary: 'Substitui bankroll', params: idParam, body: bankrollBody } },
    (req) => update(req.params.id, req.body),
  );
  app.patch(
    '/bankrolls/:id',
    {
      schema: {
        tags: tag,
        summary: 'Edita bankroll (parcial; inclui arquivar)',
        params: idParam,
        body: bankrollBody.partial(),
      },
    },
    (req) => update(req.params.id, req.body),
  );

  app.delete(
    '/bankrolls/:id',
    { schema: { tags: tag, summary: 'Exclui bankroll e suas apostas', params: idParam } },
    (req, reply) => {
      ctx.bankroll(req.params.id);
      ctx.db.delete(schema.bankrolls).where(eq(schema.bankrolls.id, req.params.id)).run();
      ctx.invalidate(req.params.id);
      reply.code(204).send();
    },
  );

  app.post(
    '/bankrolls/:id/duplicate',
    {
      schema: {
        tags: tag,
        summary: 'Duplica bankroll (com apostas e transações)',
        params: idParam,
        body: z
          .object({ name: z.string().optional(), withBets: z.boolean().default(true) })
          .default({}),
      },
    },
    (req, reply) => {
      const src = ctx.bankroll(req.params.id);
      const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = src;
      const copy = ctx.store.sqlite.transaction(() => {
        const created = ctx.db
          .insert(schema.bankrolls)
          .values({ ...rest, archived: false, name: req.body.name ?? `${src.name} (cópia)` })
          .returning()
          .get();
        if (req.body.withBets) {
          const bets = ctx.db
            .select()
            .from(schema.bets)
            .where(eq(schema.bets.bankrollId, src.id))
            .all();
          for (let i = 0; i < bets.length; i += 200) {
            ctx.db
              .insert(schema.bets)
              .values(
                bets
                  .slice(i, i + 200)
                  .map(({ id: _b, ...b }) => ({ ...b, bankrollId: created.id })),
              )
              .run();
          }
          const txs = ctx.db
            .select()
            .from(schema.transactions)
            .where(eq(schema.transactions.bankrollId, src.id))
            .all();
          if (txs.length)
            ctx.db
              .insert(schema.transactions)
              .values(txs.map(({ id: _t, ...t }) => ({ ...t, bankrollId: created.id })))
              .run();
        }
        return created;
      })();
      reply.code(201);
      return summary(ctx, copy);
    },
  );

  // ---------- apostas do bankroll ----------
  app.get(
    '/bankrolls/:id/bets',
    {
      schema: {
        tags: ['Apostas'],
        summary: 'Lista apostas (filtros, ordenação, paginação) com totais por mês',
        params: idParam,
        querystring: filtersQuery
          .merge(pageQuery)
          .extend({ includeTransactions: z.literal('true').optional() }),
      },
    },
    (req) => {
      const bankroll = ctx.bankroll(req.params.id);
      const tz = ctx.settings().timeZone;
      const f = toFilters(req.query, tz);
      const list = sortBets(filtered(ctx, bankroll.id, f), req.query.sort, req.query.order);
      const { page, limit } = req.query;
      const months = byPeriod(list, 'month', f.timeZone)
        .map((m) => ({ month: m.key, bets: m.bets, profit: m.profit, staked: m.staked }))
        .reverse();
      const days = byPeriod(list, 'day', f.timeZone).map((d) => ({ day: d.key, profit: d.profit }));
      if (req.query.includeTransactions && (!req.query.sort || req.query.sort === 'placedAt')) {
        const txs =
          hasActiveFilters(f) && !f.transactionType?.length
            ? []
            : ctx.db
                .select()
                .from(schema.transactions)
                .where(eq(schema.transactions.bankrollId, bankroll.id))
                .all()
                .filter((tx) => {
                  if (!f.transactionType?.length) return true;
                  if (!f.transactionType.includes(tx.type)) return false;
                  const day = periodKey(tx.date, 'day', f.timeZone);
                  if (f.day && f.day !== day) return false;
                  if (f.from && (f.from.length === 10 ? day : tx.date) < f.from) return false;
                  if (f.to && (f.to.length === 10 ? day : tx.date) > f.to) return false;
                  return true;
                });
        const entries = [
          ...list.map(({ bet }) => ({ kind: 'bet' as const, date: bet.placedAt, row: bet })),
          ...txs.map((row) => ({ kind: 'transaction' as const, date: row.date, row })),
        ].sort((a, b) => {
          const order = a.date.localeCompare(b.date) || a.row.id - b.row.id;
          return req.query.order === 'asc' ? order : -order;
        });
        const current = entries.slice((page - 1) * limit, page * limit);
        return {
          data: current.flatMap((item) => (item.kind === 'bet' ? [item.row] : [])),
          transactions: current.flatMap((item) => (item.kind === 'transaction' ? [item.row] : [])),
          total: entries.length,
          transactionCount: txs.length,
          page,
          limit,
          months,
          days,
        };
      }
      return {
        data: list.slice((page - 1) * limit, page * limit).map((e) => e.bet),
        total: list.length,
        page,
        limit,
        months,
        days,
      };
    },
  );

  app.post(
    '/bankrolls/:id/bets',
    {
      schema: {
        tags: ['Apostas'],
        summary: 'Cria aposta (aceita Idempotency-Key)',
        params: idParam,
        body: betBody,
      },
    },
    (req, reply) => {
      const keyHeader = req.headers['idempotency-key'];
      const idem =
        typeof keyHeader === 'string' && keyHeader ? `bets:${req.params.id}:${keyHeader}` : null;
      if (idem) {
        const hit = ctx.db
          .select()
          .from(schema.idempotencyKeys)
          .where(eq(schema.idempotencyKeys.key, idem))
          .get();
        if (hit) {
          reply
            .code(hit.statusCode)
            .header('idempotent-replay', 'true')
            .header('content-type', 'application/json');
          return reply.send(hit.response);
        }
      }
      const row = ctx.createBet(req.params.id, req.body);
      if (idem) {
        ctx.db
          .insert(schema.idempotencyKeys)
          .values({ key: idem, statusCode: 201, response: JSON.stringify(row) })
          .run();
      }
      ctx.emitBetChange(null, row);
      reply.code(201);
      return row;
    },
  );

  // ---------- leituras calculadas ----------
  app.get(
    '/bankrolls/:id/stats',
    {
      schema: {
        tags: ['Estatísticas'],
        summary: 'Estatísticas completas (aceita os filtros da UI)',
        params: idParam,
        querystring: filtersQuery,
      },
    },
    (req) => {
      const bankroll = ctx.bankroll(req.params.id);
      const f = toFilters(req.query, ctx.settings().timeZone);
      return statsFor(ctx, bankroll, filtered(ctx, bankroll.id, f), hasActiveFilters(f));
    },
  );

  app.get(
    '/bankrolls/:id/equity-curve',
    {
      schema: {
        tags: ['Estatísticas'],
        summary: 'Curva de capital/lucro acumulado',
        params: idParam,
        querystring: filtersQuery.extend({
          points: z.coerce.number().int().min(2).max(5000).default(600),
        }),
      },
    },
    (req) => {
      const bankroll = ctx.bankroll(req.params.id);
      const { points, ...q } = req.query;
      const f = toFilters(q, ctx.settings().timeZone);
      const isFiltered = hasActiveFilters(f);
      const curve = equityCurve(
        filtered(ctx, bankroll.id, f),
        bankroll.initialBankroll,
        isFiltered ? [] : ctx.transactions(bankroll.id),
      );
      return {
        currency: bankroll.currency,
        initialBankroll: bankroll.initialBankroll,
        total: curve.length,
        points: downsample(curve, points),
      };
    },
  );

  app.get(
    '/bankrolls/:id/calendar',
    {
      schema: {
        tags: ['Estatísticas'],
        summary: 'Calendário mensal: lucro e nº de apostas por dia',
        params: idParam,
        querystring: filtersQuery.extend({
          month: z
            .string()
            .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM.')
            .optional(),
        }),
      },
    },
    (req) => {
      const bankroll = ctx.bankroll(req.params.id);
      const { month, ...q } = req.query;
      const tz = ctx.settings().timeZone;
      const f = toFilters(q, tz);
      const m = month ?? new Date().toISOString().slice(0, 7);
      return {
        currency: bankroll.currency,
        ...calendarMonth(filtered(ctx, bankroll.id, f), m, f.timeZone),
      };
    },
  );

  // ---------- transações ----------
  const validateTransactionBookmaker = (id: number | null | undefined) => {
    if (id == null) return;
    if (
      !ctx.db
        .select({ id: schema.bookmakers.id })
        .from(schema.bookmakers)
        .where(eq(schema.bookmakers.id, id))
        .get()
    )
      throw notFound('Casa de apostas');
  };
  app.get(
    '/bankrolls/:id/transactions',
    {
      schema: {
        tags: ['Transações'],
        summary: 'Lista depósitos e retiradas',
        params: idParam,
        querystring: pageQuery,
      },
    },
    (req) => {
      ctx.bankroll(req.params.id);
      const rows = ctx.db
        .select()
        .from(schema.transactions)
        .where(eq(schema.transactions.bankrollId, req.params.id))
        .orderBy(desc(schema.transactions.date), desc(schema.transactions.id))
        .all();
      const { page, limit } = req.query;
      return {
        data: rows.slice((page - 1) * limit, page * limit),
        total: rows.length,
        page,
        limit,
      };
    },
  );

  app.post(
    '/bankrolls/:id/transactions',
    {
      schema: {
        tags: ['Transações'],
        summary: 'Registra depósito ou retirada',
        params: idParam,
        body: transactionBody,
      },
    },
    (req, reply) => {
      ctx.bankroll(req.params.id);
      validateTransactionBookmaker(req.body.bookmakerId);
      const row = ctx.db
        .insert(schema.transactions)
        .values({
          ...req.body,
          bankrollId: req.params.id,
          date: new Date(req.body.date ?? Date.now()).toISOString(),
        })
        .returning()
        .get();
      ctx.hooks.emit('bankroll.updated', summary(ctx, ctx.bankroll(req.params.id)));
      reply.code(201);
      return row;
    },
  );

  const txParams = z.object({
    id: z.coerce.number().int().positive(),
    txId: z.coerce.number().int().positive(),
  });
  const findTx = (id: number, txId: number) => {
    const row = ctx.db
      .select()
      .from(schema.transactions)
      .where(eq(schema.transactions.id, txId))
      .get();
    if (!row || row.bankrollId !== id) throw notFound('Transação');
    return row;
  };
  app.patch(
    '/bankrolls/:id/transactions/:txId',
    {
      schema: {
        tags: ['Transações'],
        summary: 'Edita transação',
        params: txParams,
        body: transactionBody.partial(),
      },
    },
    (req) => {
      findTx(req.params.id, req.params.txId);
      validateTransactionBookmaker(req.body.bookmakerId);
      const patch = {
        ...req.body,
        ...(req.body.date ? { date: new Date(req.body.date).toISOString() } : {}),
      };
      const row = Object.keys(patch).length
        ? ctx.db
            .update(schema.transactions)
            .set(patch)
            .where(eq(schema.transactions.id, req.params.txId))
            .returning()
            .get()
        : findTx(req.params.id, req.params.txId);
      if (Object.keys(patch).length)
        ctx.hooks.emit('bankroll.updated', summary(ctx, ctx.bankroll(req.params.id)));
      return row;
    },
  );
  app.delete(
    '/bankrolls/:id/transactions/:txId',
    { schema: { tags: ['Transações'], summary: 'Exclui transação', params: txParams } },
    (req, reply) => {
      findTx(req.params.id, req.params.txId);
      ctx.db.delete(schema.transactions).where(eq(schema.transactions.id, req.params.txId)).run();
      ctx.hooks.emit('bankroll.updated', summary(ctx, ctx.bankroll(req.params.id)));
      reply.code(204).send();
    },
  );
}
