import {
  betFilter,
  byEvRange,
  byFormat,
  byOddsRange,
  byOutcome,
  byPeriod,
  byStakeRange,
  computeStatsFromEvaluated,
  groupBets,
  hasActiveFilters,
  type GroupRow,
} from '@stakeforge/core';
import { z } from 'zod';
import type { App } from '../app.js';
import { schema } from '../db/index.js';
import { badRequest, unprocessable } from '../errors.js';
import { filtersQuery, toFilters } from '../schemas.js';
import type { BetRow, Ctx, Ev } from '../services.js';
import { sheetSource } from './balancesheets.js';

export const DIMENSIONS = [
  'all',
  'period',
  'sport',
  'competition',
  'tipster',
  'bookmaker',
  'category',
  'betType',
  'market',
  'method',
  'bankroll',
] as const;

const LOOKUP_DIMS: Record<string, { table: keyof typeof TABLES; column: keyof BetRow }> = {
  sport: { table: 'sports', column: 'sportId' },
  competition: { table: 'competitions', column: 'competitionId' },
  tipster: { table: 'tipsters', column: 'tipsterId' },
  bookmaker: { table: 'bookmakers', column: 'bookmakerId' },
  category: { table: 'categories', column: 'categoryId' },
  market: { table: 'betTypes', column: 'betTypeId' },
  method: { table: 'methods', column: 'methodId' },
};
const TABLES = {
  sports: schema.sports,
  competitions: schema.competitions,
  tipsters: schema.tipsters,
  bookmakers: schema.bookmakers,
  categories: schema.categories,
  betTypes: schema.betTypes,
  methods: schema.methods,
};

export function byLookup(ctx: Ctx, bets: Ev[], dim: string): GroupRow[] {
  const def = LOOKUP_DIMS[dim]!;
  const names = new Map(
    ctx.db
      .select()
      .from(TABLES[def.table])
      .all()
      .map((r) => [r.id, r.name]),
  );
  return groupBets(bets, (e) => {
    const id = e.bet[def.column] as number | null;
    return id == null
      ? { key: 'none', label: '' }
      : { key: String(id), label: names.get(id) ?? `#${id}` };
  }).sort((a, b) => b.profit - a.profit);
}

export function analyzerRoutes(app: App, ctx: Ctx) {
  app.get(
    '/analyzer',
    {
      schema: {
        tags: ['Analyzer'],
        summary: 'Análise agregada de um bankroll ou balanço por dimensão',
        description:
          'dimension: all (KPIs + tabelas por status, formato, faixa de valor, faixa de odd, casa e faixa de EV), period (dia da semana, mês, hora, ano) ou uma dimensão (sport, competition, tipster, bookmaker, category, betType = formato, market, method, bankroll).',
        querystring: filtersQuery.extend({
          bankrollId: z.coerce.number().int().positive().optional(),
          balanceSheetId: z.coerce.number().int().positive().optional(),
          dimension: z.enum(DIMENSIONS).default('all'),
        }),
      },
    },
    (req) => {
      const { bankrollId, balanceSheetId, dimension, ...q } = req.query;
      if (!bankrollId === !balanceSheetId)
        throw badRequest('Informe bankrollId ou balanceSheetId (apenas um).');
      const settings = ctx.settings();
      const f = toFilters(q, settings.timeZone);

      let source: {
        kind: 'bankroll' | 'balanceSheet';
        id: number;
        name: string;
        currency: string | null;
      };
      let bets: Ev[];
      let initial = 0;
      let bankrollNames = new Map<number, string>();
      if (bankrollId) {
        const b = ctx.bankroll(bankrollId);
        source = { kind: 'bankroll', id: b.id, name: b.name, currency: b.currency };
        bets = ctx.bets(b.id);
        initial = b.initialBankroll;
        bankrollNames = new Map([[b.id, b.name]]);
      } else {
        const s = sheetSource(ctx, balanceSheetId!);
        if (!s.bets) {
          throw unprocessable(
            'O balanço mistura moedas. Informe as taxas de conversão para analisar em conjunto.',
            { currencies: s.currencies },
          );
        }
        source = { kind: 'balanceSheet', id: s.sheet.id, name: s.sheet.name, currency: s.currency };
        bets = s.bets;
        initial = s.bankrolls.reduce((sum, b) => sum + b.initialBankroll * s.rate(b.currency)!, 0);
        bankrollNames = new Map(s.bankrolls.map((b) => [b.id, b.name]));
      }
      if (hasActiveFilters(f)) {
        const pred = betFilter(f);
        bets = bets.filter((e) => pred(e.bet));
      }

      const head = { source, dimension, filtered: hasActiveFilters(f), total: bets.length };
      if (dimension === 'all') {
        return {
          ...head,
          stats: computeStatsFromEvaluated(bets, {
            initialBankroll: initial,
            voidBreaksStreak: settings.voidBreaksStreak,
            timeZone: settings.timeZone,
          }),
          tables: {
            status: byOutcome(bets),
            format: byFormat(bets),
            stakeRange: byStakeRange(bets),
            oddsRange: byOddsRange(bets),
            bookmaker: byLookup(ctx, bets, 'bookmaker'),
            evRange: byEvRange(bets),
          },
        };
      }
      if (dimension === 'period') {
        const tz = f.timeZone;
        return {
          ...head,
          tables: {
            weekday: byPeriod(bets, 'weekday', tz),
            month: byPeriod(bets, 'month', tz),
            hour: byPeriod(bets, 'hour', tz),
            year: byPeriod(bets, 'year', tz),
          },
        };
      }
      if (dimension === 'betType') return { ...head, rows: byFormat(bets) };
      if (dimension === 'bankroll') {
        return {
          ...head,
          rows: groupBets(bets, (e) => ({
            key: String(e.bet.bankrollId),
            label: bankrollNames.get(e.bet.bankrollId) ?? '',
          })),
        };
      }
      return { ...head, rows: byLookup(ctx, bets, dimension) };
    },
  );
}
