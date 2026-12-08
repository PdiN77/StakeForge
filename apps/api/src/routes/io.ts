import { hasActiveFilters } from '@stakeforge/core';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { App } from '../app.js';
import { schema } from '../db/index.js';
import { badRequest, unprocessable } from '../errors.js';
import {
  IMPORT_FIELDS,
  REQUIRED_IMPORT_FIELDS,
  parseBool,
  parseCsv,
  parseDate,
  parseNumber,
  parseStatus,
  parseType,
  parseXlsx,
  suggestMapping,
  toCsv,
  toXlsx,
  type ImportField,
} from '../io.js';
import { betBody, filtersQuery, idParam, toFilters, type BetBody } from '../schemas.js';
import type { Ctx } from '../services.js';
import { filtered } from './bankrolls.js';

const LOOKUP_FIELDS = {
  sport: { table: schema.sports, key: 'sportId' },
  competition: { table: schema.competitions, key: 'competitionId' },
  bookmaker: { table: schema.bookmakers, key: 'bookmakerId' },
  tipster: { table: schema.tipsters, key: 'tipsterId' },
  category: { table: schema.categories, key: 'categoryId' },
  betType: { table: schema.betTypes, key: 'betTypeId' },
  method: { table: schema.methods, key: 'methodId' },
} as const;

const importBody = z.object({
  filename: z.string().optional(),
  format: z.enum(['csv', 'xlsx']).optional(),
  content: z.string().optional().describe('Conteúdo CSV em texto'),
  contentBase64: z.string().optional().describe('Arquivo CSV ou XLSX em base64'),
  mapping: z.record(z.string()).optional().describe('campo → cabeçalho da coluna'),
  dateOrder: z.enum(['auto', 'dmy', 'mdy', 'iso']).default('auto'),
  dryRun: z.boolean().default(false).describe('true = só pré-visualiza, não grava'),
});

export function ioRoutes(app: App, ctx: Ctx) {
  app.post(
    '/bankrolls/:id/import',
    {
      bodyLimit: 60 * 1024 * 1024,
      schema: {
        tags: ['Import/Export'],
        summary:
          'Importa apostas de CSV/XLSX com mapeamento de colunas e pré-visualização (dryRun)',
        params: idParam,
        body: importBody,
      },
    },
    async (req, reply) => {
      const bankroll = ctx.bankroll(req.params.id);
      const b = req.body;
      const isXlsx = b.format === 'xlsx' || (!b.format && /\.xlsx$/i.test(b.filename ?? ''));
      let rows: string[][];
      try {
        if (isXlsx) {
          if (!b.contentBase64) throw new Error('Envie o XLSX em contentBase64.');
          rows = await parseXlsx(Buffer.from(b.contentBase64, 'base64'));
        } else {
          const text =
            b.content ??
            (b.contentBase64 ? Buffer.from(b.contentBase64, 'base64').toString('utf8') : null);
          if (text === null) throw new Error('Envie content ou contentBase64.');
          rows = parseCsv(text);
        }
      } catch (e) {
        throw badRequest(
          'Não foi possível ler o arquivo: ' + (e instanceof Error ? e.message : String(e)),
        );
      }
      if (rows.length < 1) throw unprocessable('O arquivo está vazio.');
      const headers = rows[0]!.map((h) => h.trim());
      const mapping = { ...suggestMapping(headers), ...(b.mapping ?? {}) } as Partial<
        Record<ImportField, string>
      >;
      for (const [field, header] of Object.entries(mapping)) {
        if (header && !headers.includes(header))
          throw unprocessable(`Coluna "${header}" (campo ${field}) não existe no arquivo.`);
      }
      const missing = REQUIRED_IMPORT_FIELDS.filter((f) => !mapping[f]);
      const col = (r: string[], f: ImportField): string | undefined => {
        const h = mapping[f];
        if (!h) return undefined;
        const v = r[headers.indexOf(h)];
        return v === undefined || v.trim() === '' ? undefined : v.trim();
      };

      // caches de cadastros por nome (minúsculas)
      const caches = Object.fromEntries(
        Object.entries(LOOKUP_FIELDS).map(([f, def]) => [
          f,
          new Map(
            ctx.db
              .select()
              .from(def.table)
              .all()
              .map((r) => [r.name.toLowerCase(), r.id]),
          ),
        ]),
      ) as Record<keyof typeof LOOKUP_FIELDS, Map<string, number>>;
      const created: Record<string, number> = {};
      const resolve = (
        f: keyof typeof LOOKUP_FIELDS,
        name: string | undefined,
        write: boolean,
      ): number | null | undefined => {
        if (!name) return undefined;
        const hit = caches[f].get(name.toLowerCase());
        if (hit) return hit;
        if (!write) return null;
        const row = ctx.db.insert(LOOKUP_FIELDS[f].table).values({ name }).returning().get();
        caches[f].set(name.toLowerCase(), row.id);
        created[f] = (created[f] ?? 0) + 1;
        return row.id;
      };

      const offset = tzOffsetMinutes(ctx.settings().timeZone);
      const errors: { row: number; message: string }[] = [];
      const parsed: { row: number; bet: BetBody; names: Record<string, string | undefined> }[] = [];
      if (missing.length === 0) {
        rows.slice(1).forEach((r, i) => {
          const line = i + 2;
          const names: Record<string, string | undefined> = {};
          const raw: Record<string, unknown> = {
            type: parseType(col(r, 'type')),
            event: col(r, 'event') ?? '',
            odds: parseNumber(col(r, 'odds')) ?? undefined,
            stake: parseNumber(col(r, 'stake')) ?? undefined,
            closingOdds: parseNumber(col(r, 'closingOdds')),
            commission: parseNumber(col(r, 'commission')) ?? undefined,
            cashoutValue: parseNumber(col(r, 'cashoutValue')),
            probability: parseNumber(col(r, 'probability')),
            freeBet: parseBool(col(r, 'freeBet')),
            live: parseBool(col(r, 'live')),
            comment: col(r, 'comment') ?? null,
            adjustments: {
              side: col(r, 'side')?.toLowerCase(),
              commissionAmount: parseNumber(col(r, 'commissionAmount')) ?? undefined,
              commissionBasis: col(r, 'commissionBasis')?.toLowerCase(),
              winBonus: parseNumber(col(r, 'winBonus')) ?? undefined,
              eachWayReturn: parseNumber(col(r, 'eachWayReturn')) ?? undefined,
            },
          };
          const status = parseStatus(col(r, 'status'));
          if (status === null)
            return void errors.push({
              row: line,
              message: `Status desconhecido: "${col(r, 'status')}".`,
            });
          raw.status = status;
          const placed = col(r, 'placedAt');
          if (placed) {
            const d = parseDate(placed, b.dateOrder, offset);
            if (!d) return void errors.push({ row: line, message: `Data inválida: "${placed}".` });
            raw.placedAt = d;
          }
          const ev = col(r, 'eventAt');
          if (ev) raw.eventAt = parseDate(ev, b.dateOrder, offset);
          const sels = col(r, 'selections');
          if (sels) {
            try {
              raw.selections = JSON.parse(sels);
            } catch {
              return void errors.push({
                row: line,
                message: 'Coluna de seleções não é um JSON válido.',
              });
            }
          }
          const sys = col(r, 'system');
          if (sys && raw.type === 'system') {
            raw.systemLabel = sys;
            const k = /^(\d+)\/\d+$/.exec(sys);
            const sizes = k
              ? [Number(k[1])]
              : sys
                  .split(/[,+ ]+/)
                  .map(Number)
                  .filter((n) => n > 0);
            if (sizes.length) raw.systemSizes = sizes;
          }
          if (raw.type !== 'single' && !raw.selections) raw.type = 'single';
          for (const f of Object.keys(LOOKUP_FIELDS) as (keyof typeof LOOKUP_FIELDS)[])
            names[f] = col(r, f);
          const check = betBody.safeParse(raw);
          if (!check.success) {
            const issue = check.error.issues[0]!;
            return void errors.push({
              row: line,
              message: `${issue.path.join('.') || 'linha'}: ${issue.message}`,
            });
          }
          if (check.data.status === 'cashout' && check.data.cashoutValue == null)
            return void errors.push({ row: line, message: 'Cashout sem valor de cashout.' });
          if (check.data.type === 'single' && check.data.odds === undefined)
            return void errors.push({ row: line, message: 'Odd ausente.' });
          parsed.push({ row: line, bet: check.data, names });
        });
      }

      const preview = parsed.slice(0, 10).map((p) => ({ row: p.row, ...p.bet, ...p.names }));
      const base = {
        bankrollId: bankroll.id,
        headers,
        mapping,
        missingFields: missing,
        fields: IMPORT_FIELDS.map((f) => ({
          field: f.field,
          label: f.label,
          required: REQUIRED_IMPORT_FIELDS.includes(f.field),
        })),
        totalRows: rows.length - 1,
        validRows: parsed.length,
        errors: errors.slice(0, 200),
        errorCount: errors.length,
        preview,
      };
      if (b.dryRun || missing.length > 0) return { ...base, dryRun: true, imported: 0 };

      let imported = 0;
      ctx.store.sqlite.transaction(() => {
        for (const p of parsed) {
          const ids: Record<string, number | null | undefined> = {};
          for (const [f, def] of Object.entries(LOOKUP_FIELDS))
            ids[def.key] = resolve(f as keyof typeof LOOKUP_FIELDS, p.names[f], true);
          try {
            ctx.createBet(bankroll.id, { ...p.bet, ...ids });
            imported++;
          } catch (e) {
            errors.push({ row: p.row, message: e instanceof Error ? e.message : String(e) });
          }
        }
      })();
      ctx.clearCache();
      reply.code(201);
      return {
        ...base,
        errors: errors.slice(0, 200),
        errorCount: errors.length,
        dryRun: false,
        imported,
        created,
      };
    },
  );

  app.get(
    '/bankrolls/:id/export',
    {
      schema: {
        tags: ['Import/Export'],
        summary: 'Exporta apostas em CSV ou XLSX (aceita os filtros da UI)',
        params: idParam,
        querystring: filtersQuery.extend({ format: z.enum(['csv', 'xlsx']).default('csv') }),
      },
    },
    async (req, reply) => {
      const bankroll = ctx.bankroll(req.params.id);
      const { format, ...q } = req.query;
      const f = toFilters(q, ctx.settings().timeZone);
      const list = filtered(ctx, bankroll.id, f);
      const names = Object.fromEntries(
        Object.entries(LOOKUP_FIELDS).map(([field, def]) => [
          field,
          new Map(
            ctx.db
              .select()
              .from(def.table)
              .orderBy(sql`id`)
              .all()
              .map((r) => [r.id, r.name]),
          ),
        ]),
      ) as Record<keyof typeof LOOKUP_FIELDS, Map<number, string>>;
      const STATUS: Record<string, string> = {
        pending: 'Pendente',
        won: 'Ganha',
        lost: 'Perdida',
        void: 'Reembolsada',
        half_won: 'Meio ganha',
        half_lost: 'Meio perdida',
        cashout: 'Cashout',
        cancelled: 'Cancelada',
      };
      const TYPE: Record<string, string> = {
        single: 'Simples',
        multiple: 'Múltipla',
        system: 'Sistema',
      };
      const header = [...IMPORT_FIELDS.map((x) => x.label), 'Lucro', 'Moeda'];
      const name = (field: keyof typeof LOOKUP_FIELDS, id: number | null) =>
        id == null ? '' : (names[field].get(id) ?? '');
      const rows: (string | number | boolean | null)[][] = [header];
      for (const { bet, profit } of [...list].reverse()) {
        rows.push([
          bet.placedAt,
          bet.eventAt ?? '',
          bet.event,
          TYPE[bet.type]!,
          STATUS[bet.status]!,
          bet.odds,
          bet.stake,
          name('sport', bet.sportId),
          name('competition', bet.competitionId),
          name('bookmaker', bet.bookmakerId),
          name('tipster', bet.tipsterId),
          name('category', bet.categoryId),
          name('betType', bet.betTypeId),
          name('method', bet.methodId),
          bet.closingOdds ?? '',
          bet.commission || '',
          bet.cashoutValue ?? '',
          bet.probability ?? '',
          bet.freeBet ? 'sim' : '',
          bet.live ? 'sim' : '',
          bet.comment ?? '',
          bet.selections ? JSON.stringify(bet.selections) : '',
          bet.type === 'system' ? (bet.systemLabel ?? (bet.systemSizes ?? []).join(',')) : '',
          bet.adjustments?.side ?? '',
          bet.adjustments?.commissionAmount ?? '',
          bet.adjustments?.commissionBasis ?? '',
          bet.adjustments?.winBonus ?? '',
          bet.adjustments?.eachWayReturn ?? '',
          bet.status === 'pending' ? '' : profit,
          bankroll.currency,
        ]);
      }
      const safe = bankroll.name.replace(/[^\w-]+/g, '_') || 'bankroll';
      const suffix = hasActiveFilters(f) ? '-filtrado' : '';
      if (format === 'xlsx') {
        reply
          .header(
            'content-type',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          )
          .header('content-disposition', `attachment; filename="${safe}${suffix}.xlsx"`);
        return reply.send(await toXlsx('Apostas', rows));
      }
      reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', `attachment; filename="${safe}${suffix}.csv"`);
      return reply.send(toCsv(rows));
    },
  );
}

/** Offset atual (minutos a leste de UTC) de um fuso IANA. */
export function tzOffsetMinutes(timeZone: string, at = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(at);
  const p = Object.fromEntries(parts.map((x) => [x.type, Number(x.value)])) as Record<
    string,
    number
  >;
  const asUtc = Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!);
  return Math.round((asUtc - at.getTime()) / 60_000);
}
