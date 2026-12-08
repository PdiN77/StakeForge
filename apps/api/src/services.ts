import {
  betOutcome,
  betProfit,
  deriveMultipleStatus,
  evaluateSystem,
  multipleOdds,
  type BetStatus,
  type EvaluatedBet,
  type Selection,
  type Transaction,
} from '@stakeforge/core';
import { desc, eq, inArray } from 'drizzle-orm';
import type { Config } from './config.js';
import { DEFAULT_SETTINGS, schema, type Store } from './db/index.js';
import { notFound, unprocessable } from './errors.js';
import type { BetBody, BetPatch } from './schemas.js';
import { WebhookDispatcher } from './webhooks.js';

export type BetRow = typeof schema.bets.$inferSelect;
export type BankrollRow = typeof schema.bankrolls.$inferSelect;
export type Ev = EvaluatedBet<BetRow>;
export type Settings = {
  -readonly [K in keyof typeof DEFAULT_SETTINGS]: (typeof DEFAULT_SETTINGS)[K] extends boolean
    ? boolean
    : string;
};

const now = () => new Date().toISOString();

/** Contexto compartilhado pelas rotas. */
export class Ctx {
  readonly hooks: WebhookDispatcher;
  private betCache = new Map<number, Ev[]>();

  constructor(
    readonly store: Store,
    readonly config: Config,
  ) {
    this.hooks = new WebhookDispatcher(store, config);
  }

  get db() {
    return this.store.db;
  }

  clearCache(): void {
    this.betCache.clear();
  }

  invalidate(bankrollId: number): void {
    this.betCache.delete(bankrollId);
  }

  // ---------- configurações ----------
  settings(): Settings {
    const rows = this.db.select().from(schema.settings).all();
    const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
    for (const r of rows) out[r.key] = r.value;
    return out as Settings;
  }

  saveSettings(patch: Partial<Settings>): Settings {
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      this.db
        .insert(schema.settings)
        .values({ key, value })
        .onConflictDoUpdate({ target: schema.settings.key, set: { value } })
        .run();
    }
    return this.settings();
  }

  // ---------- bankrolls ----------
  bankroll(id: number): BankrollRow {
    const row = this.db.select().from(schema.bankrolls).where(eq(schema.bankrolls.id, id)).get();
    if (!row) throw notFound('Bankroll');
    return row;
  }

  transactions(bankrollId: number): Transaction[] {
    return this.db
      .select()
      .from(schema.transactions)
      .where(eq(schema.transactions.bankrollId, bankrollId))
      .all();
  }

  /** Apostas avaliadas de um bankroll (da mais recente para a mais antiga), com cache em memória. */
  bets(bankrollId: number): Ev[] {
    let cached = this.betCache.get(bankrollId);
    if (!cached) {
      const rows = this.db
        .select()
        .from(schema.bets)
        .where(eq(schema.bets.bankrollId, bankrollId))
        .orderBy(desc(schema.bets.placedAt), desc(schema.bets.id))
        .all();
      cached = rows.map((bet) => ({
        bet,
        profit: bet.profit,
        outcome: bet.outcome as Ev['outcome'],
      }));
      this.betCache.set(bankrollId, cached);
    }
    return cached;
  }

  bet(id: number): BetRow {
    const row = this.db.select().from(schema.bets).where(eq(schema.bets.id, id)).get();
    if (!row) throw notFound('Aposta');
    return row;
  }

  betsByIds(ids: number[]): BetRow[] {
    if (ids.length === 0) return [];
    const out: BetRow[] = [];
    for (let i = 0; i < ids.length; i += 500) {
      out.push(
        ...this.db
          .select()
          .from(schema.bets)
          .where(inArray(schema.bets.id, ids.slice(i, i + 500)))
          .all(),
      );
    }
    return out;
  }

  private bookmakerCommission(id: number | null | undefined): number {
    if (!id) return 0;
    return (
      this.db.select().from(schema.bookmakers).where(eq(schema.bookmakers.id, id)).get()
        ?.commission ?? 0
    );
  }

  /**
   * Normaliza uma aposta para gravação: calcula odd de múltipla, deriva status de
   * múltipla/sistema a partir das seleções, valida regras e calcula lucro e resultado.
   */
  normalize(
    input: BetBody | BetPatch,
    existing?: BetRow,
  ): Omit<BetRow, 'id' | 'bankrollId' | 'createdAt'> {
    const base = existing ?? ({} as Partial<BetRow>);
    const pick = <K extends keyof BetBody>(k: K): BetBody[K] | undefined =>
      (input[k] !== undefined ? input[k] : (base as Record<string, unknown>)[k]) as
        BetBody[K] | undefined;

    const type = pick('type') ?? 'single';
    let status = (pick('status') ?? 'pending') as BetStatus;
    let selections = (pick('selections') ?? null) as Selection[] | null;
    let systemSizes = pick('systemSizes') ?? null;
    let odds = pick('odds');
    const stake = pick('stake');
    if (stake === undefined) throw unprocessable('Informe o valor apostado.');

    if (type === 'single') {
      selections = null;
      systemSizes = null;
      if (odds === undefined) throw unprocessable('Informe a odd.');
    } else {
      if (!selections || selections.length < 2) {
        throw unprocessable('Múltiplas e sistemas precisam de ao menos 2 seleções.');
      }
      const explicit =
        input.status !== undefined && (!existing || input.status !== existing.status);
      const allPending = selections.every((s) => s.status === 'pending');
      // Liquidação rápida: propaga o status da aposta para as seleções pendentes.
      if (explicit && (input.selections === undefined || allPending)) {
        if (status === 'won' || status === 'lost' || status === 'void') {
          const to = status;
          selections = selections.map((s) => (s.status === 'pending' ? { ...s, status: to } : s));
        } else if (status === 'pending') {
          selections = selections.map((s) => ({ ...s, status: 'pending' as const }));
        }
      }
      odds = multipleOdds(selections.map((s) => ({ ...s, status: 'pending' as const })));
      if (type === 'multiple') {
        systemSizes = null;
        if (status !== 'cashout' && status !== 'cancelled') {
          const derived = deriveMultipleStatus(selections);
          const half = status === 'half_won' || status === 'half_lost';
          if (!(half && derived === 'pending')) status = derived;
        }
      } else {
        if (!systemSizes || systemSizes.length === 0) {
          throw unprocessable('Informe o tipo de sistema (tamanhos das combinações).');
        }
        if (systemSizes.some((k) => k > selections!.length)) {
          throw unprocessable('O sistema pede combinações maiores que o número de seleções.');
        }
        if (status !== 'cashout' && status !== 'cancelled') {
          const sys = evaluateSystem(selections, systemSizes, stake);
          status = selections.every((selection) => selection.status === 'cancelled')
            ? 'cancelled'
            : sys.profit === null
              ? 'pending'
              : sys.profit > 0
                ? 'won'
                : sys.profit < 0
                  ? 'lost'
                  : 'void';
        }
      }
    }

    let cashoutValue = pick('cashoutValue') ?? null;
    if (status === 'cashout') {
      if (cashoutValue === null) throw unprocessable('Informe o valor do cashout.');
    } else {
      cashoutValue = null;
    }

    const bookmakerId = pick('bookmakerId') ?? null;
    const adjustments = pick('adjustments') ?? null;
    if (adjustments?.side === 'lay' && type !== 'single')
      throw unprocessable('Contra (Lay) precisa de uma única seleção.');
    const commission =
      input.commission !== undefined
        ? input.commission
        : existing
          ? existing.commission
          : this.bookmakerCommission(bookmakerId);

    const placedAt = new Date(pick('placedAt') ?? now()).toISOString();
    const eventAtRaw = pick('eventAt');
    const row = {
      type,
      status,
      event: pick('event') ?? '',
      sportId: pick('sportId') ?? null,
      competitionId: pick('competitionId') ?? null,
      bookmakerId,
      tipsterId: pick('tipsterId') ?? null,
      categoryId: pick('categoryId') ?? null,
      betTypeId: pick('betTypeId') ?? null,
      methodId: pick('methodId') ?? null,
      odds: odds!,
      closingOdds: pick('closingOdds') ?? null,
      stake,
      commission,
      adjustments,
      cashoutValue,
      freeBet: pick('freeBet') ?? false,
      live: pick('live') ?? false,
      probability: pick('probability') ?? null,
      comment: pick('comment') ?? null,
      placedAt,
      eventAt: eventAtRaw ? new Date(eventAtRaw).toISOString() : null,
      selections,
      systemSizes,
      systemLabel: type === 'system' ? (pick('systemLabel') ?? null) : null,
      profit: 0,
      outcome: 'pending',
      updatedAt: now(),
    };
    row.profit = betProfit(row);
    row.outcome = betOutcome(row, row.profit);
    return row;
  }

  createBet(bankrollId: number, input: BetBody): BetRow {
    this.bankroll(bankrollId);
    const values = this.normalize(input);
    const row = this.db
      .insert(schema.bets)
      .values({ ...values, bankrollId })
      .returning()
      .get();
    this.invalidate(bankrollId);
    return row;
  }

  updateBet(id: number, patch: BetPatch): { before: BetRow; after: BetRow } {
    const before = this.bet(id);
    const values = this.normalize(patch, before);
    const bankrollId = patch.bankrollId ?? before.bankrollId;
    if (bankrollId !== before.bankrollId) this.bankroll(bankrollId);
    const after = this.db
      .update(schema.bets)
      .set({ ...values, bankrollId })
      .where(eq(schema.bets.id, id))
      .returning()
      .get();
    this.invalidate(before.bankrollId);
    this.invalidate(bankrollId);
    return { before, after };
  }

  deleteBet(id: number): BetRow {
    const row = this.bet(id);
    this.db.delete(schema.bets).where(eq(schema.bets.id, id)).run();
    this.invalidate(row.bankrollId);
    return row;
  }

  /** Dispara os webhooks de uma alteração de aposta. */
  emitBetChange(before: BetRow | null, after: BetRow): void {
    if (!before) {
      this.hooks.emit('bet.created', after);
      if (after.status !== 'pending') this.hooks.emit('bet.settled', after);
      return;
    }
    this.hooks.emit('bet.updated', after);
    if (before.status === 'pending' && after.status !== 'pending')
      this.hooks.emit('bet.settled', after);
  }
}
