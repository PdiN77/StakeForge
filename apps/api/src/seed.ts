import { mulberry32, type Selection } from '@stakeforge/core';
import { schema } from './db/index.js';
import type { BetBody } from './schemas.js';
import type { Ctx } from './services.js';

const SPORTS: Record<string, { competitions: string[]; teams: string[] }> = {
  Futebol: {
    competitions: [
      'Brasileirão Série A',
      'Copa do Brasil',
      'Libertadores',
      'Premier League',
      'La Liga',
      'Champions League',
    ],
    teams: [
      'Flamengo',
      'Palmeiras',
      'Corinthians',
      'São Paulo',
      'Grêmio',
      'Internacional',
      'Atlético-MG',
      'Botafogo',
      'Fluminense',
      'Cruzeiro',
      'Bahia',
      'Fortaleza',
      'Arsenal',
      'Liverpool',
      'Real Madrid',
      'Barcelona',
      'Manchester City',
      'Bayern',
    ],
  },
  Basquete: {
    competitions: ['NBA', 'NBB', 'Euroliga'],
    teams: [
      'Lakers',
      'Celtics',
      'Warriors',
      'Bucks',
      'Nuggets',
      'Heat',
      'Knicks',
      'Suns',
      'Mavericks',
      'Clippers',
      'Flamengo Basquete',
      'Franca',
    ],
  },
  Tênis: {
    competitions: ['ATP Masters 1000', 'Roland Garros', 'Wimbledon', 'US Open', 'ATP 500'],
    teams: [
      'Sinner',
      'Alcaraz',
      'Djokovic',
      'Zverev',
      'Medvedev',
      'Fonseca',
      'Rune',
      'Fritz',
      'Ruud',
      'de Minaur',
    ],
  },
  Vôlei: {
    competitions: ['Superliga', 'Liga das Nações'],
    teams: [
      'Sada Cruzeiro',
      'Minas',
      'Sesi',
      'Praia Clube',
      'Brasil',
      'Itália',
      'Polônia',
      'França',
    ],
  },
  MMA: {
    competitions: ['UFC'],
    teams: [
      'Pereira',
      'Oliveira',
      'Makhachev',
      'Topuria',
      'Du Plessis',
      'Pantoja',
      'Jones',
      'Aspinall',
    ],
  },
  eSports: {
    competitions: ['CS2 Major', 'LoL Worlds'],
    teams: ['FURIA', 'NAVI', 'Vitality', 'G2', 'T1', 'LOUD', 'MIBR', 'FaZe'],
  },
};
const MARKETS = [
  'Resultado final',
  'Mais/Menos gols',
  'Ambas marcam',
  'Handicap asiático',
  'Vencedor',
  'Total de pontos',
  'Escanteios',
  'Dupla chance',
];
const BOOKMAKERS: [string, number, string][] = [
  ['Bet365', 0, '#1f8a4c'],
  ['Betano', 0, '#e8642c'],
  ['Pinnacle', 0, '#c0392b'],
  ['Betfair Exchange', 5, '#f2b632'],
  ['Sportingbet', 0, '#2c6fbb'],
];
const TIPSTERS = ['Próprio', 'KingPanda', 'ValorCerto', 'LinhaFina'];
const CATEGORIES: [string, string][] = [
  ['Valor', '#3f9d6b'],
  ['Ao vivo', '#d9a441'],
  ['Pré-jogo', '#4f86c6'],
  ['Longo prazo', '#9b6fc4'],
];
const METHODS = ['Modelo próprio', 'Seguindo tipster', 'Arbitragem', 'Intuição'];

export interface DemoResult {
  bankrolls: { id: number; name: string; bets: number }[];
  bets: number;
}

/** Cria 2 bankrolls com cerca de 2000 apostas realistas. Determinístico para a mesma seed. */
export function seedDemo(ctx: Ctx, seed = 2026): DemoResult {
  const rand = mulberry32(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;
  const chance = (p: number) => rand() < p;
  const between = (a: number, b: number) => a + rand() * (b - a);
  const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
  const db = ctx.db;

  const idOf = <T extends { id: number; name: string }>(rows: T[]) =>
    new Map(rows.map((r) => [r.name, r.id]));
  const upsert = (
    table:
      | typeof schema.sports
      | typeof schema.tipsters
      | typeof schema.methods
      | typeof schema.betTypes,
    names: string[],
  ) => {
    const existing = new Set(
      db
        .select()
        .from(table)
        .all()
        .map((r) => r.name),
    );
    const missing = names.filter((n) => !existing.has(n));
    if (missing.length)
      db.insert(table)
        .values(missing.map((name) => ({ name })))
        .run();
    return idOf(db.select().from(table).all());
  };

  return ctx.store.sqlite.transaction((): DemoResult => {
    const sportIds = upsert(schema.sports, Object.keys(SPORTS));
    const tipsterIds = upsert(schema.tipsters, TIPSTERS);
    const methodIds = upsert(schema.methods, METHODS);
    const marketIds = upsert(schema.betTypes, MARKETS);
    const haveBm = new Set(
      db
        .select()
        .from(schema.bookmakers)
        .all()
        .map((r) => r.name),
    );
    for (const [name, commission, color] of BOOKMAKERS)
      if (!haveBm.has(name)) db.insert(schema.bookmakers).values({ name, commission, color }).run();
    const bookmakerIds = idOf(db.select().from(schema.bookmakers).all());
    const haveCat = new Set(
      db
        .select()
        .from(schema.categories)
        .all()
        .map((r) => r.name),
    );
    for (const [name, color] of CATEGORIES)
      if (!haveCat.has(name)) db.insert(schema.categories).values({ name, color }).run();
    const categoryIds = idOf(db.select().from(schema.categories).all());
    const compIds = new Map<string, number>();
    const haveComp = new Map(
      db
        .select()
        .from(schema.competitions)
        .all()
        .map((r) => [r.name, r.id]),
    );
    for (const [sport, def] of Object.entries(SPORTS)) {
      for (const name of def.competitions) {
        const id =
          haveComp.get(name) ??
          db
            .insert(schema.competitions)
            .values({ name, sportId: sportIds.get(sport)! })
            .returning()
            .get().id;
        compIds.set(name, id);
      }
    }

    const selection = (
      sport: string,
    ): { event: string; competition: string; market: string; odds: number; p: number } => {
      const def = SPORTS[sport]!;
      const a = pick(def.teams);
      let b = pick(def.teams);
      while (b === a) b = pick(def.teams);
      const odds = round(1.25 + Math.pow(rand(), 2.2) * 5.5, 2);
      return {
        event: `${a} x ${b}`,
        competition: pick(def.competitions),
        market: pick(MARKETS),
        odds,
        p: Math.min(0.97, (1 / odds) * between(0.96, 1.13)),
      };
    };
    const settle = (p: number): Selection['status'] => {
      const r = rand();
      if (r < 0.025) return 'void';
      if (r < 0.04) return 'half_won';
      if (r < 0.055) return 'half_lost';
      return chance(p) ? 'won' : 'lost';
    };

    const make = (
      name: string,
      currency: string,
      initial: number,
      count: number,
      sports: string[],
      unit: number,
      months: number,
    ) => {
      const end = Date.now();
      const start = end - months * 30 * 86_400_000;
      const bankroll = db
        .insert(schema.bankrolls)
        .values({
          name,
          currency,
          initialBankroll: initial,
          startDate: new Date(start).toISOString(),
          unitMode: 'fixed',
          unitValue: unit,
          stakeLimitPct: 10,
          description: 'Dados de demonstração (fictícios).',
        })
        .returning()
        .get();
      for (let i = 0; i < count; i++) {
        const t = start + ((i + rand()) / count) * (end - start);
        const date = new Date(t);
        date.setUTCHours(Math.floor(between(13, 26)) % 24, pick([0, 15, 30, 45]), 0, 0);
        const placedAt = new Date(Math.min(date.getTime(), end - 60_000)).toISOString();
        const sport = pick(sports);
        const recent = i >= count - 9;
        const stake = round(unit * pick([0.5, 1, 1, 1, 1.5, 2, 2, 3, 5]), 2);
        const bookmaker = pick(BOOKMAKERS)[0];
        const live = chance(0.18);
        const common: Partial<BetBody> = {
          sportId: sportIds.get(sport)!,
          bookmakerId: bookmakerIds.get(bookmaker)!,
          tipsterId: tipsterIds.get(pick(TIPSTERS))!,
          categoryId: categoryIds.get(live ? 'Ao vivo' : pick(CATEGORIES)[0])!,
          methodId: methodIds.get(pick(METHODS))!,
          live,
          placedAt,
          eventAt: new Date(Date.parse(placedAt) + between(1, 72) * 3_600_000).toISOString(),
          freeBet: chance(0.02),
        };
        const kind = rand();
        if (kind < 0.085) {
          const n = 2 + Math.floor(rand() * 3);
          const sels = Array.from({ length: n }, () => selection(sport));
          ctx.createBet(bankroll.id, {
            ...common,
            type: 'multiple',
            status: 'pending',
            event: `Múltipla ${n} seleções`,
            stake: round(stake / 2, 2),
            selections: sels.map((s) => ({
              event: s.event,
              competition: s.competition,
              market: s.market,
              odds: s.odds,
              status: recent ? 'pending' : settle(s.p),
            })),
          } as BetBody);
          continue;
        }
        if (kind < 0.1) {
          const sels = Array.from({ length: 3 }, () => selection(sport));
          ctx.createBet(bankroll.id, {
            ...common,
            type: 'system',
            status: 'pending',
            event: 'Sistema 2/3',
            stake: round(stake * 1.5, 2),
            systemSizes: [2],
            systemLabel: '2/3',
            selections: sels.map((s) => ({
              event: s.event,
              competition: s.competition,
              market: s.market,
              odds: s.odds,
              status: recent ? 'pending' : settle(s.p),
            })),
          } as BetBody);
          continue;
        }
        const s = selection(sport);
        let status: BetBody['status'] = recent && chance(0.6) ? 'pending' : settle(s.p);
        let cashoutValue: number | undefined;
        if (status !== 'pending' && chance(0.03)) {
          status = 'cashout';
          cashoutValue = round(stake * between(0.4, Math.max(1.1, s.odds * 0.8)), 2);
        }
        ctx.createBet(bankroll.id, {
          ...common,
          type: 'single',
          status,
          cashoutValue,
          event: `${s.event} — ${s.market}`,
          competitionId: compIds.get(s.competition)!,
          betTypeId: marketIds.get(s.market)!,
          odds: s.odds,
          stake,
          closingOdds: chance(0.6)
            ? round(Math.max(1.02, s.odds * between(0.9, 1.06)), 2)
            : undefined,
          probability: chance(0.5)
            ? round(Math.min(98, s.p * 100 * between(0.97, 1.05)), 1)
            : undefined,
          comment: chance(0.08)
            ? pick([
                'Linha abriu errada',
                'Desfalque importante',
                'Valor no handicap',
                'Entrada ao vivo após gol',
                'Stake reduzido por variância',
              ])
            : undefined,
        } as BetBody);
      }
      const mid = (f: number) => new Date(start + f * (end - start)).toISOString();
      db.insert(schema.transactions)
        .values([
          {
            bankrollId: bankroll.id,
            type: 'deposit',
            amount: round(initial * 0.25),
            date: mid(0.35),
            note: 'Aporte',
          },
          {
            bankrollId: bankroll.id,
            type: 'withdrawal',
            amount: round(initial * 0.15),
            date: mid(0.7),
            note: 'Retirada de lucro',
          },
        ])
        .run();
      ctx.invalidate(bankroll.id);
      return { id: bankroll.id, name, bets: count };
    };

    const a = make(
      'Futebol Valor',
      'BRL',
      10000,
      1400,
      ['Futebol', 'Futebol', 'Futebol', 'Vôlei', 'MMA'],
      100,
      14,
    );
    const b = make(
      'NBA & Tênis',
      'EUR',
      2000,
      600,
      ['Basquete', 'Basquete', 'Tênis', 'eSports'],
      20,
      9,
    );
    db.insert(schema.risings)
      .values({
        name: 'Alavancagem de fim de semana',
        currency: 'BRL',
        initialStake: 50,
        steps: [
          { odds: 1.5, status: 'won', label: 'Flamengo vence' },
          { odds: 1.62, status: 'won', label: 'Mais de 1,5 gols' },
          { odds: 1.48, status: 'pending', label: 'Sinner vence' },
          { odds: 1.55, status: 'pending' },
        ],
      })
      .run();
    return { bankrolls: [a, b], bets: a.bets + b.bets };
  })();
}
