import { count, eq, sql } from 'drizzle-orm';
import type { SQLiteColumn, SQLiteTableWithColumns } from 'drizzle-orm/sqlite-core';
import { z } from 'zod';
import type { App } from '../app.js';
import { schema } from '../db/index.js';
import { conflict, notFound } from '../errors.js';
import { idParam, pageQuery } from '../schemas.js';
import type { Ctx } from '../services.js';

const color = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Use uma cor #rrggbb.')
  .nullable()
  .optional();
const name = z.string().trim().min(1, 'Informe o nome.').max(120);

interface Lookup {
  path: string;
  label: string;
  tag: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: SQLiteTableWithColumns<any>;
  betColumn: SQLiteColumn;
  body: z.ZodObject<z.ZodRawShape>;
}

export const LOOKUPS: Lookup[] = [
  {
    path: 'sports',
    label: 'Esporte',
    tag: 'Esportes',
    table: schema.sports,
    betColumn: schema.bets.sportId,
    body: z.object({ name, color }),
  },
  {
    path: 'competitions',
    label: 'Competição',
    tag: 'Competições',
    table: schema.competitions,
    betColumn: schema.bets.competitionId,
    body: z.object({ name, color, sportId: z.number().int().positive().nullable().optional() }),
  },
  {
    path: 'bookmakers',
    label: 'Casa de apostas',
    tag: 'Casas de apostas',
    table: schema.bookmakers,
    betColumn: schema.bets.bookmakerId,
    body: z.object({ name, color, commission: z.number().min(0).max(100).default(0) }),
  },
  {
    path: 'tipsters',
    label: 'Tipster',
    tag: 'Tipsters',
    table: schema.tipsters,
    betColumn: schema.bets.tipsterId,
    body: z.object({ name, color, website: z.string().trim().max(2048).nullable().optional() }),
  },
  {
    path: 'categories',
    label: 'Categoria',
    tag: 'Categorias',
    table: schema.categories,
    betColumn: schema.bets.categoryId,
    body: z.object({ name, color }),
  },
  {
    path: 'bet-types',
    label: 'Tipo de aposta',
    tag: 'Tipos de aposta',
    table: schema.betTypes,
    betColumn: schema.bets.betTypeId,
    body: z.object({ name, color }),
  },
  {
    path: 'methods',
    label: 'Método',
    tag: 'Métodos',
    table: schema.methods,
    betColumn: schema.bets.methodId,
    body: z.object({ name, color }),
  },
];

function isUnique(e: unknown): boolean {
  return e instanceof Error && /UNIQUE constraint failed/.test(e.message);
}

export function lookupRoutes(app: App, ctx: Ctx) {
  for (const l of LOOKUPS) {
    const tags = [l.tag];
    const usage = (): Map<number, number> => {
      const rows = ctx.db
        .select({ id: l.betColumn, n: count() })
        .from(schema.bets)
        .groupBy(l.betColumn)
        .all();
      return new Map(rows.filter((r) => r.id != null).map((r) => [r.id as number, r.n]));
    };
    const find = (id: number) => {
      const row = ctx.db.select().from(l.table).where(eq(l.table.id, id)).get();
      if (!row) throw notFound(l.label);
      return row as Record<string, unknown> & { id: number };
    };
    const guard = <T>(fn: () => T): T => {
      try {
        return fn();
      } catch (e) {
        if (isUnique(e)) throw conflict(`Já existe um(a) ${l.label.toLowerCase()} com esse nome.`);
        throw e;
      }
    };

    app.get(
      `/${l.path}`,
      {
        schema: {
          tags,
          summary: `Lista ${l.tag.toLowerCase()} (com nº de apostas que usam cada item)`,
          querystring: pageQuery.extend({
            limit: z.coerce.number().int().min(1).max(2000).default(1000),
            q: z.string().optional(),
          }),
        },
      },
      (req) => {
        const used = usage();
        let rows = ctx.db
          .select()
          .from(l.table)
          .orderBy(sql`name COLLATE NOCASE`)
          .all() as (Record<string, unknown> & { id: number; name: string })[];
        if (req.query.q) {
          const q = req.query.q.toLowerCase();
          rows = rows.filter((r) => r.name.toLowerCase().includes(q));
        }
        const { page, limit } = req.query;
        return {
          data: rows
            .slice((page - 1) * limit, page * limit)
            .map((r) => ({ ...r, betCount: used.get(r.id) ?? 0 })),
          total: rows.length,
          page,
          limit,
        };
      },
    );

    app.get(
      `/${l.path}/:id`,
      { schema: { tags, summary: `Detalhe de ${l.label.toLowerCase()}`, params: idParam } },
      (req) => ({ ...find(req.params.id), betCount: usage().get(req.params.id) ?? 0 }),
    );

    app.post(
      `/${l.path}`,
      { schema: { tags, summary: `Cria ${l.label.toLowerCase()}`, body: l.body } },
      (req, reply) => {
        const row = guard(() => ctx.db.insert(l.table).values(req.body).returning().get());
        reply.code(201);
        return { ...(row as object), betCount: 0 };
      },
    );

    const update = (id: number, body: Record<string, unknown>) => {
      find(id);
      const row = guard(() =>
        ctx.db.update(l.table).set(body).where(eq(l.table.id, id)).returning().get(),
      );
      return { ...(row as object), betCount: usage().get(id) ?? 0 };
    };
    app.put(
      `/${l.path}/:id`,
      {
        schema: {
          tags,
          summary: `Substitui ${l.label.toLowerCase()}`,
          params: idParam,
          body: l.body,
        },
      },
      (req) => update(req.params.id, req.body),
    );
    app.patch(
      `/${l.path}/:id`,
      {
        schema: {
          tags,
          summary: `Edita ${l.label.toLowerCase()}`,
          params: idParam,
          body: l.body.partial(),
        },
      },
      (req) => update(req.params.id, req.body),
    );

    app.delete(
      `/${l.path}/:id`,
      {
        schema: {
          tags,
          summary: `Exclui ${l.label.toLowerCase()}. Em uso: 409, a menos que informe reassignTo (id) ou force=true`,
          params: idParam,
          querystring: z.object({
            reassignTo: z.coerce.number().int().positive().optional(),
            force: z.enum(['true', 'false']).optional(),
          }),
        },
      },
      (req, reply) => {
        const { id } = req.params;
        find(id);
        const inUse = usage().get(id) ?? 0;
        if (inUse > 0) {
          if (req.query.reassignTo) {
            if (req.query.reassignTo === id) throw conflict('Escolha outro item para reatribuir.');
            find(req.query.reassignTo);
            ctx.db
              .update(schema.bets)
              .set({
                [l.betColumn.name === 'sport_id' ? 'sportId' : camel(l.betColumn.name)]:
                  req.query.reassignTo,
              })
              .where(eq(l.betColumn, id))
              .run();
          } else if (req.query.force !== 'true') {
            throw conflict(
              `${l.label} em uso por ${inUse} aposta(s). Reatribua ou force a exclusão.`,
              { betCount: inUse },
            );
          }
        }
        ctx.db.delete(l.table).where(eq(l.table.id, id)).run();
        ctx.clearCache();
        reply.code(204).send();
      },
    );
  }
}

function camel(s: string): string {
  return s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
}
