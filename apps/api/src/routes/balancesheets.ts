import {
  betFilter,
  computeStatsFromEvaluated,
  downsample,
  equityCurve,
  hasActiveFilters,
  type BetFilters,
  type Transaction,
} from '@stakeforge/core';
import { eq } from 'drizzle-orm';
import type { App } from '../app.js';
import { schema } from '../db/index.js';
import { notFound, unprocessable } from '../errors.js';
import { balanceSheetBody, filtersQuery, idParam, toFilters } from '../schemas.js';
import type { BankrollRow, Ctx, Ev } from '../services.js';

const tag = ['Balanços'];

export interface SheetSource {
  sheet: typeof schema.balanceSheets.$inferSelect;
  bankrolls: BankrollRow[];
  currencies: string[];
  /** single: uma moeda; converted: taxas informadas para todas; mixed: moedas sem conversão. */
  mode: 'single' | 'converted' | 'mixed';
  currency: string | null;
  rate: (currency: string) => number | null;
  /** Apostas sem conversão, mais recentes primeiro. */
  raw: Ev[];
  /** Apostas convertidas para a moeda do balanço; null quando mode = mixed. */
  bets: Ev[] | null;
}

function convert(e: Ev, rate: number): Ev {
  if (rate === 1) return e;
  const adjustments = e.bet.adjustments;
  return {
    bet: {
      ...e.bet,
      stake: e.bet.stake * rate,
      cashoutValue: e.bet.cashoutValue == null ? null : e.bet.cashoutValue * rate,
      adjustments: adjustments && {
        ...adjustments,
        commissionAmount:
          adjustments.commissionAmount == null ? undefined : adjustments.commissionAmount * rate,
        winBonus: adjustments.winBonus == null ? undefined : adjustments.winBonus * rate,
        eachWayReturn:
          adjustments.eachWayReturn == null ? undefined : adjustments.eachWayReturn * rate,
      },
    },
    profit: e.profit * rate,
    outcome: e.outcome,
  };
}

const byDateDesc = (a: Ev, b: Ev) =>
  a.bet.placedAt < b.bet.placedAt ? 1 : a.bet.placedAt > b.bet.placedAt ? -1 : 0;

export function sheetSource(ctx: Ctx, id: number): SheetSource {
  const sheet = ctx.db
    .select()
    .from(schema.balanceSheets)
    .where(eq(schema.balanceSheets.id, id))
    .get();
  if (!sheet) throw notFound('Balanço');
  const links = ctx.db
    .select()
    .from(schema.balanceSheetBankrolls)
    .where(eq(schema.balanceSheetBankrolls.balanceSheetId, id))
    .all();
  const bankrolls = links.map((l) => ctx.bankroll(l.bankrollId));
  const currencies = [...new Set(bankrolls.map((b) => b.currency))];
  const base = sheet.baseCurrency ?? currencies[0] ?? null;
  const rates = sheet.rates ?? {};
  const rate = (c: string): number | null => (c === base ? 1 : (rates[c] ?? null));
  const mode: SheetSource['mode'] =
    currencies.length <= 1
      ? 'single'
      : currencies.every((c) => rate(c) !== null)
        ? 'converted'
        : 'mixed';
  const raw = bankrolls.flatMap((b) => ctx.bets(b.id)).sort(byDateDesc);
  const bets =
    mode === 'mixed'
      ? null
      : bankrolls
          .flatMap((b) => ctx.bets(b.id).map((e) => convert(e, rate(b.currency)!)))
          .sort(byDateDesc);
  return {
    sheet,
    bankrolls,
    currencies,
    mode,
    currency: mode === 'mixed' ? null : mode === 'single' ? (currencies[0] ?? base) : base,
    rate,
    raw,
    bets,
  };
}

function apply(list: Ev[], f: BetFilters): Ev[] {
  if (!hasActiveFilters(f)) return list;
  const pred = betFilter(f);
  return list.filter((e) => pred(e.bet));
}

function sheetDto(ctx: Ctx, id: number) {
  const s = sheetSource(ctx, id);
  return {
    ...s.sheet,
    bankrollIds: s.bankrolls.map((b) => b.id),
    currencies: s.currencies,
    mode: s.mode,
    currency: s.currency,
  };
}

export function balanceSheetRoutes(app: App, ctx: Ctx) {
  const setLinks = (id: number, bankrollIds: number[]) => {
    for (const b of bankrollIds) ctx.bankroll(b);
    ctx.db
      .delete(schema.balanceSheetBankrolls)
      .where(eq(schema.balanceSheetBankrolls.balanceSheetId, id))
      .run();
    ctx.db
      .insert(schema.balanceSheetBankrolls)
      .values([...new Set(bankrollIds)].map((bankrollId) => ({ balanceSheetId: id, bankrollId })))
      .run();
  };

  app.get('/balancesheets', { schema: { tags: tag, summary: 'Lista balanços' } }, () => {
    const rows = ctx.db.select().from(schema.balanceSheets).orderBy(schema.balanceSheets.id).all();
    return { data: rows.map((r) => sheetDto(ctx, r.id)), total: rows.length };
  });

  app.post(
    '/balancesheets',
    { schema: { tags: tag, summary: 'Cria balanço', body: balanceSheetBody } },
    (req, reply) => {
      const { bankrollIds, ...rest } = req.body;
      const id = ctx.store.sqlite.transaction(() => {
        const row = ctx.db.insert(schema.balanceSheets).values(rest).returning().get();
        setLinks(row.id, bankrollIds);
        return row.id;
      })();
      reply.code(201);
      return sheetDto(ctx, id);
    },
  );

  app.get(
    '/balancesheets/:id',
    { schema: { tags: tag, summary: 'Detalhe do balanço', params: idParam } },
    (req) => sheetDto(ctx, req.params.id),
  );

  const update = (id: number, body: Partial<typeof balanceSheetBody._type>) => {
    sheetSource(ctx, id);
    const { bankrollIds, ...rest } = body;
    ctx.store.sqlite.transaction(() => {
      if (Object.keys(rest).length)
        ctx.db.update(schema.balanceSheets).set(rest).where(eq(schema.balanceSheets.id, id)).run();
      if (bankrollIds) setLinks(id, bankrollIds);
    })();
    return sheetDto(ctx, id);
  };
  app.put(
    '/balancesheets/:id',
    {
      schema: { tags: tag, summary: 'Substitui balanço', params: idParam, body: balanceSheetBody },
    },
    (req) => update(req.params.id, req.body),
  );
  app.patch(
    '/balancesheets/:id',
    {
      schema: {
        tags: tag,
        summary: 'Edita balanço (inclui taxas de conversão)',
        params: idParam,
        body: balanceSheetBody.partial(),
      },
    },
    (req) => update(req.params.id, req.body),
  );

  app.delete(
    '/balancesheets/:id',
    { schema: { tags: tag, summary: 'Exclui balanço', params: idParam } },
    (req, reply) => {
      sheetSource(ctx, req.params.id);
      ctx.db.delete(schema.balanceSheets).where(eq(schema.balanceSheets.id, req.params.id)).run();
      reply.code(204).send();
    },
  );

  app.get(
    '/balancesheets/:id/stats',
    {
      schema: {
        tags: tag,
        summary:
          'KPIs consolidados, curva combinada e tabela por bankroll. Moedas diferentes só são somadas com taxa de conversão.',
        params: idParam,
        querystring: filtersQuery,
      },
    },
    (req) => {
      const s = sheetSource(ctx, req.params.id);
      const settings = ctx.settings();
      const f = toFilters(req.query, settings.timeZone);
      const opts = { voidBreaksStreak: settings.voidBreaksStreak, timeZone: settings.timeZone };
      const scaleTx = (b: BankrollRow, rate: number): Transaction[] =>
        ctx.transactions(b.id).map((t) => ({ ...t, amount: t.amount * rate }));

      const perBankroll = s.bankrolls.map((b) => ({
        id: b.id,
        name: b.name,
        currency: b.currency,
        rate: s.rate(b.currency),
        stats: computeStatsFromEvaluated(apply(ctx.bets(b.id), f), {
          ...opts,
          initialBankroll: b.initialBankroll,
          transactions: ctx.transactions(b.id),
          startDate: b.startDate,
        }),
      }));

      const group = (bankrolls: BankrollRow[], bets: Ev[], rateOf: (b: BankrollRow) => number) => {
        const initial = bankrolls.reduce((sum, b) => sum + b.initialBankroll * rateOf(b), 0);
        const txs = bankrolls.flatMap((b) => scaleTx(b, rateOf(b)));
        const list = apply(bets, f);
        return {
          stats: computeStatsFromEvaluated(list, {
            ...opts,
            initialBankroll: initial,
            transactions: txs,
          }),
          curve: downsample(equityCurve(list, initial, hasActiveFilters(f) ? [] : txs), 600),
        };
      };

      const consolidated = s.bets
        ? { currency: s.currency, ...group(s.bankrolls, s.bets, (b) => s.rate(b.currency)!) }
        : null;
      const byCurrency = s.currencies.map((currency) => {
        const list = s.bankrolls.filter((b) => b.currency === currency);
        return {
          currency,
          ...group(
            list,
            list.flatMap((b) => ctx.bets(b.id)),
            () => 1,
          ),
        };
      });
      const missingRates = s.currencies.filter((c) => s.rate(c) === null);
      if (s.mode === 'mixed' && missingRates.length === 0)
        throw unprocessable('Taxas de conversão inconsistentes.');
      return {
        id: s.sheet.id,
        name: s.sheet.name,
        mode: s.mode,
        currency: s.currency,
        currencies: s.currencies,
        missingRates,
        filtered: hasActiveFilters(f),
        consolidated,
        byCurrency,
        bankrolls: perBankroll,
      };
    },
  );
}
