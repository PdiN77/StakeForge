import { hasActiveFilters, betFilter } from '@stakeforge/core';
import { inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { App } from '../app.js';
import { schema } from '../db/index.js';
import { unprocessable } from '../errors.js';
import { betPatch, bulkBody, filtersQuery, idParam, pageQuery, toFilters } from '../schemas.js';
import type { BetRow, Ctx, Ev } from '../services.js';
import { sortBets } from './bankrolls.js';
import { sheetSource } from './balancesheets.js';

const tag = ['Apostas'];

export function betRoutes(app: App, ctx: Ctx) {
  app.get(
    '/bets',
    {
      schema: {
        tags: tag,
        summary: 'Lista apostas de um ou mais bankrolls (ou de um balanço)',
        querystring: filtersQuery.merge(pageQuery).extend({
          bankrollId: z
            .preprocess(
              (v) => (typeof v === 'string' ? v.split(',') : v),
              z.array(z.coerce.number().int().positive()),
            )
            .optional(),
          balanceSheetId: z.coerce.number().int().positive().optional(),
        }),
      },
    },
    (req) => {
      const { bankrollId, balanceSheetId, page, limit, sort, order, ...q } = req.query;
      const f = toFilters(q, ctx.settings().timeZone);
      let all: Ev[];
      if (balanceSheetId) all = sheetSource(ctx, balanceSheetId).raw;
      else {
        const idsList =
          bankrollId ??
          ctx.db
            .select({ id: schema.bankrolls.id })
            .from(schema.bankrolls)
            .all()
            .map((r) => r.id);
        for (const id of idsList) ctx.bankroll(id);
        all = idsList.flatMap((id) => ctx.bets(id));
        if (idsList.length > 1)
          all = [...all].sort((a, b) => (a.bet.placedAt < b.bet.placedAt ? 1 : -1));
      }
      if (hasActiveFilters(f)) {
        const pred = betFilter(f);
        all = all.filter((e) => pred(e.bet));
      }
      const list = sortBets(all, sort, order);
      return {
        data: list.slice((page - 1) * limit, page * limit).map((e) => e.bet),
        total: list.length,
        page,
        limit,
      };
    },
  );

  app.get(
    '/bets/:id',
    { schema: { tags: tag, summary: 'Detalhe da aposta', params: idParam } },
    (req) => ctx.bet(req.params.id),
  );

  const patch = (id: number, body: z.infer<typeof betPatch>) => {
    const { before, after } = ctx.updateBet(id, body);
    ctx.emitBetChange(before, after);
    return after;
  };
  app.patch(
    '/bets/:id',
    {
      schema: {
        tags: tag,
        summary: 'Edita aposta (parcial; inclui liquidar)',
        params: idParam,
        body: betPatch,
      },
    },
    (req) => patch(req.params.id, req.body),
  );
  app.put(
    '/bets/:id',
    { schema: { tags: tag, summary: 'Substitui aposta', params: idParam, body: betPatch } },
    (req) => patch(req.params.id, req.body),
  );

  app.delete(
    '/bets/:id',
    { schema: { tags: tag, summary: 'Remove aposta', params: idParam } },
    (req, reply) => {
      const row = ctx.deleteBet(req.params.id);
      ctx.hooks.emit('bet.deleted', row);
      reply.code(204).send();
    },
  );

  app.post(
    '/bets/:id/duplicate',
    { schema: { tags: tag, summary: 'Duplica aposta', params: idParam } },
    (req, reply) => {
      const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = ctx.bet(req.params.id);
      const row = ctx.db.insert(schema.bets).values(rest).returning().get();
      ctx.invalidate(row.bankrollId);
      ctx.emitBetChange(null, row);
      reply.code(201);
      return row;
    },
  );

  app.post(
    '/bets/bulk',
    {
      schema: {
        tags: tag,
        summary: 'Cria, edita, liquida ou remove apostas em massa (transação única)',
        body: bulkBody,
      },
    },
    (req, reply) => {
      const body = req.body;
      const changes: { before: BetRow | null; after: BetRow }[] = [];
      const deleted: BetRow[] = [];
      ctx.store.sqlite.transaction(() => {
        if (body.action === 'create') {
          for (const { bankrollId, ...bet } of body.bets)
            changes.push({ before: null, after: ctx.createBet(bankrollId, bet) });
          return;
        }
        const rows = ctx.betsByIds(body.ids);
        if (rows.length !== new Set(body.ids).size) {
          const found = new Set(rows.map((r) => r.id));
          throw unprocessable('Algumas apostas não existem.', {
            missing: body.ids.filter((id) => !found.has(id)),
          });
        }
        if (body.action === 'delete') {
          for (let i = 0; i < body.ids.length; i += 500)
            ctx.db
              .delete(schema.bets)
              .where(inArray(schema.bets.id, body.ids.slice(i, i + 500)))
              .run();
          for (const r of rows) ctx.invalidate(r.bankrollId);
          deleted.push(...rows);
          return;
        }
        const p =
          body.action === 'settle'
            ? {
                status: body.status,
                ...(body.cashoutValue !== undefined ? { cashoutValue: body.cashoutValue } : {}),
              }
            : body.patch;
        for (const id of body.ids) changes.push(ctx.updateBet(id, p));
      })();
      for (const c of changes) ctx.emitBetChange(c.before, c.after);
      for (const d of deleted) ctx.hooks.emit('bet.deleted', d);
      if (body.action === 'create') reply.code(201);
      return {
        action: body.action,
        count: body.action === 'delete' ? deleted.length : changes.length,
        data: changes.map((c) => c.after),
      };
    },
  );
}
