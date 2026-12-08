import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDemo } from '../src/seed.js';
import { makeApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await makeApp();
});
afterAll(() => t.close());

describe('cadastros (configuração)', () => {
  it('seed inicial de esportes', async () => {
    const sports = await t.get('/sports');
    expect(sports.total).toBeGreaterThanOrEqual(15);
    expect(sports.data.map((s: any) => s.name)).toContain('Futebol');
  });
  it.each([
    ['bookmakers', { name: 'Bet365', commission: 0, color: '#1f8a4c' }],
    ['tipsters', { name: 'KingPanda', website: 'kingpanda.example' }],
    ['categories', { name: 'Valor', color: '#3f9d6b' }],
    ['competitions', { name: 'Brasileirão', sportId: 1 }],
    ['bet-types', { name: 'Mais/Menos' }],
    ['sports', { name: 'Padel' }],
    ['methods', { name: 'Modelo' }],
  ])('CRUD de %s', async (path, body) => {
    const created = await t.req('POST', `/${path}`, body);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ ...body, betCount: 0 });
    const id = created.body.id;
    expect((await t.get(`/${path}/${id}`)).name).toBe(body.name);
    expect((await t.req('PATCH', `/${path}/${id}`, { name: body.name + ' 2' })).body.name).toBe(
      body.name + ' 2',
    );
    expect((await t.req('PUT', `/${path}/${id}`, body)).body.name).toBe(body.name);
    expect(
      (await t.get(`/${path}?q=${encodeURIComponent(body.name.slice(0, 4))}`)).total,
    ).toBeGreaterThanOrEqual(1);
    expect((await t.req('POST', `/${path}`, { name: '' })).status).toBe(400);
    expect((await t.req('GET', `/${path}/99999`)).status).toBe(404);
    if (path !== 'competitions') expect((await t.req('POST', `/${path}`, body)).status).toBe(409);
    const tmp = await t.post(`/${path}`, { ...body, name: 'Temporário' });
    expect((await t.req('DELETE', `/${path}/${tmp.id}`)).status).toBe(204);
  });
  it('edita e limpa o site do tipster sem interferir no nome', async () => {
    const tipster = await t.post('/tipsters', {
      name: 'Tipster com site',
      website: 'site.example',
    });
    const path = `/tipsters/${tipster.id}`;
    expect((await t.req('PATCH', path, { website: '  outro.example  ' })).body).toMatchObject({
      name: 'Tipster com site',
      website: 'outro.example',
    });
    await t.req('PATCH', path, { website: null });
    expect((await t.get(path)).website).toBeNull();
  });
  it('comissão da casa vira padrão da aposta; cor inválida é rejeitada', async () => {
    expect((await t.req('POST', '/bookmakers', { name: 'X', color: 'verde' })).status).toBe(400);
    const ex = await t.post('/bookmakers', { name: 'Exchange', commission: 5 });
    const b = await t.post('/bankrolls', { name: 'Comissão' });
    const bet = await t.post(`/bankrolls/${b.id}/bets`, {
      odds: 2,
      stake: 100,
      status: 'won',
      bookmakerId: ex.id,
    });
    expect(bet.commission).toBe(5);
    expect(bet.profit).toBe(95);
    const custom = await t.post(`/bankrolls/${b.id}/bets`, {
      odds: 2,
      stake: 100,
      status: 'won',
      bookmakerId: ex.id,
      commission: 0,
    });
    expect(custom.profit).toBe(100);
  });
  it('impede excluir item em uso; permite reatribuir ou forçar', async () => {
    const list = await t.get('/bookmakers');
    const ex = list.data.find((x: any) => x.name === 'Exchange');
    const other = list.data.find((x: any) => x.name === 'Bet365');
    expect(ex.betCount).toBe(2);
    const blocked = await t.req('DELETE', `/bookmakers/${ex.id}`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.details.betCount).toBe(2);
    expect((await t.req('DELETE', `/bookmakers/${ex.id}?reassignTo=${ex.id}`)).status).toBe(409);
    expect((await t.req('DELETE', `/bookmakers/${ex.id}?reassignTo=99999`)).status).toBe(404);
    expect((await t.req('DELETE', `/bookmakers/${ex.id}?reassignTo=${other.id}`)).status).toBe(204);
    expect((await t.get(`/bookmakers/${other.id}`)).betCount).toBe(2);
    expect((await t.req('DELETE', `/bookmakers/${other.id}?force=true`)).status).toBe(204);
    const bets = await t.get('/bets');
    expect(bets.data.every((b: any) => b.bookmakerId === null)).toBe(true);
  });
});

describe('analyzer, balanços e optimizer com dados de demonstração', () => {
  let brl: number;
  let eur: number;
  let sheet: number;
  it('seed:demo cria 2 bankrolls com ~2000 apostas e todos os status', async () => {
    const out = seedDemo(t.app.ctx);
    expect(out.bets).toBe(2000);
    [brl, eur] = out.bankrolls.map((b) => b.id) as [number, number];
    const s = await t.get(`/bankrolls/${brl}/stats`);
    expect(s.betCount).toBe(1400);
    for (const k of ['win', 'loss', 'void', 'half_win', 'half_loss', 'cashout_pos', 'pending']) {
      expect(s.byOutcome[k], k).toBeGreaterThan(0);
    }
    expect((await t.get(`/bankrolls/${brl}/bets?type=multiple`)).total).toBeGreaterThan(50);
    expect((await t.get(`/bankrolls/${brl}/bets?type=system`)).total).toBeGreaterThan(5);
  });
  it('desempenho: telas principais < 300 ms com 2000 apostas', async () => {
    await t.get(`/bankrolls/${brl}/stats`);
    for (const url of [
      `/bankrolls/${brl}/stats`,
      `/bankrolls/${brl}/bets`,
      `/bankrolls/${brl}/equity-curve`,
      `/analyzer?bankrollId=${brl}`,
      `/analyzer?bankrollId=${brl}&dimension=period`,
      '/bankrolls',
    ]) {
      const start = performance.now();
      await t.get(url);
      expect(performance.now() - start, url).toBeLessThan(300);
    }
  });
  it('aba Todos: KPIs + tabelas; status soma o total; taxa de acerto igual à das estatísticas', async () => {
    const a = await t.get(`/analyzer?bankrollId=${brl}`);
    const s = await t.get(`/bankrolls/${brl}/stats`);
    expect(a.source).toMatchObject({ kind: 'bankroll', name: 'Futebol Valor', currency: 'BRL' });
    expect(a.stats.hitRate).toBe(s.hitRate);
    expect(a.stats.profit).toBe(s.profit);
    const sum = (rows: any[]) => rows.reduce((n, r) => n + r.bets, 0);
    expect(sum(a.tables.status)).toBe(1400);
    expect(sum(a.tables.format)).toBe(1400);
    expect(sum(a.tables.stakeRange)).toBe(1400);
    expect(a.tables.stakeRange).toHaveLength(5);
    expect(sum(a.tables.oddsRange)).toBe(1400);
    expect(sum(a.tables.bookmaker)).toBe(1400);
    expect(a.tables.evRange.length).toBeGreaterThan(1);
    const profit = a.tables.status.reduce((n: number, r: any) => n + r.profit, 0);
    expect(profit).toBeCloseTo(s.profit, 4);
  });
  it('aba Período e abas por dimensão', async () => {
    const p = await t.get(`/analyzer?bankrollId=${brl}&dimension=period`);
    expect(p.tables.weekday).toHaveLength(7);
    expect(p.tables.hour).toHaveLength(24);
    expect(p.tables.month.length).toBeGreaterThan(10);
    expect(p.tables.weekday.reduce((n: number, r: any) => n + r.bets, 0)).toBe(1400);
    for (const d of [
      'sport',
      'competition',
      'tipster',
      'bookmaker',
      'category',
      'betType',
      'market',
      'method',
      'bankroll',
    ]) {
      const r = await t.get(`/analyzer?bankrollId=${brl}&dimension=${d}`);
      expect(r.rows.length, d).toBeGreaterThan(0);
      expect(
        r.rows.reduce((n: number, x: any) => n + x.bets, 0),
        d,
      ).toBe(1400);
      expect(r.rows[0]).toHaveProperty('roi');
    }
    const sport = await t.get(`/analyzer?bankrollId=${brl}&dimension=sport&status=won`);
    expect(sport.filtered).toBe(true);
    expect(sport.rows.every((r: any) => r.hitRate === 1)).toBe(true);
  });
  it('validação do analyzer', async () => {
    expect((await t.req('GET', '/analyzer')).status).toBe(400);
    expect((await t.req('GET', `/analyzer?bankrollId=${brl}&balanceSheetId=1`)).status).toBe(400);
    expect((await t.req('GET', `/analyzer?bankrollId=${brl}&dimension=x`)).status).toBe(400);
    expect((await t.req('GET', '/analyzer?bankrollId=99999')).status).toBe(404);
  });
  it('balanço: CRUD e moedas diferentes nunca são somadas sem taxa', async () => {
    const created = await t.req('POST', '/balancesheets', {
      name: 'Tudo',
      bankrollIds: [brl, eur],
    });
    expect(created.status).toBe(201);
    sheet = created.body.id;
    expect(created.body).toMatchObject({
      mode: 'mixed',
      currency: null,
      currencies: ['BRL', 'EUR'],
    });
    const mixed = await t.get(`/balancesheets/${sheet}/stats`);
    expect(mixed.consolidated).toBeNull();
    expect(mixed.missingRates).toEqual(['EUR']);
    expect(mixed.byCurrency.map((c: any) => c.currency)).toEqual(['BRL', 'EUR']);
    expect(mixed.bankrolls).toHaveLength(2);
    expect((await t.req('GET', `/analyzer?balanceSheetId=${sheet}`)).status).toBe(422);
    const withRates = await t.req('PATCH', `/balancesheets/${sheet}`, {
      baseCurrency: 'BRL',
      rates: { EUR: 6 },
    });
    expect(withRates.body).toMatchObject({ mode: 'converted', currency: 'BRL' });
    const conv = await t.get(`/balancesheets/${sheet}/stats`);
    const [b, e] = conv.bankrolls;
    expect(conv.consolidated.currency).toBe('BRL');
    expect(conv.consolidated.stats.profit).toBeCloseTo(b.stats.profit + e.stats.profit * 6, 3);
    expect(conv.consolidated.stats.betCount).toBe(2000);
    expect(conv.consolidated.curve.length).toBeGreaterThan(100);
    const an = await t.get(`/analyzer?balanceSheetId=${sheet}&dimension=bankroll`);
    expect(an.source).toMatchObject({ kind: 'balanceSheet', name: 'Tudo', currency: 'BRL' });
    expect(an.rows).toHaveLength(2);
    expect((await t.get(`/bets?balanceSheetId=${sheet}&limit=1`)).total).toBe(2000);
    expect((await t.get('/balancesheets')).total).toBe(1);
    expect(
      (await t.req('PUT', `/balancesheets/${sheet}`, { name: 'Só BRL', bankrollIds: [brl] })).body
        .mode,
    ).toBe('single');
    expect((await t.get(`/balancesheets/${sheet}/stats?status=won`)).filtered).toBe(true);
    expect((await t.req('POST', '/balancesheets', { name: 'x', bankrollIds: [] })).status).toBe(
      400,
    );
    expect(
      (await t.req('POST', '/balancesheets', { name: 'x', bankrollIds: [99999] })).status,
    ).toBe(404);
    expect((await t.req('GET', '/balancesheets/99999')).status).toBe(404);
  });
  it('optimizer: fonte bankroll usa a moeda do bankroll e é determinístico com seed', async () => {
    const body = {
      source: { kind: 'bankroll', bankrollId: eur, bets: 200 },
      stakeMode: 'fixed',
      baseStake: 10,
      onLoss: { op: 'mul', value: 2, base: 'last' },
      resetOnWin: true,
      simulations: 100,
      seed: 7,
    };
    const a = await t.post('/optimizer/simulate', body);
    const b = await t.post('/optimizer/simulate', body);
    expect(a).toEqual(b);
    expect(a.currency).toBe('EUR');
    expect(a.initialBankroll).toBe(2000);
    expect(a.simulations).toBe(100);
    expect(a.distribution.p5).toBeLessThanOrEqual(a.distribution.median);
    expect(a.distribution.median).toBeLessThanOrEqual(a.distribution.p95);
    expect(a.distribution.bustProbability).toBeGreaterThanOrEqual(0);
    expect(a.band[0].p50).toBe(2000);
    expect(a.highlighted.curve.length).toBe(a.band.length);
  });
  it('optimizer: fonte aleatória e validação', async () => {
    const r = await t.post('/optimizer/simulate', {
      source: { kind: 'random', bets: 100, odds: 1.9, winRate: 0.4 },
      initialBankroll: 1000,
      baseStake: 10,
      seed: 1,
    });
    expect(r.highlighted.bets).toBe(100);
    expect(r.highlighted.finalCapital).toBeCloseTo(1000 + r.highlighted.profit, 6);
    expect(r.currency).toBe('BRL');
    const bad = { source: { kind: 'random', bets: 100, odds: 1, winRate: 0.4 } };
    expect((await t.req('POST', '/optimizer/simulate', bad)).status).toBe(400);
    const many = {
      source: { kind: 'random', bets: 100, odds: 2, winRate: 0.4 },
      simulations: 5000,
    };
    expect((await t.req('POST', '/optimizer/simulate', many)).status).toBe(400);
    const empty = await t.post('/bankrolls', { name: 'Sem apostas' });
    const none = { source: { kind: 'bankroll', bankrollId: empty.id, bets: 10 } };
    expect((await t.req('POST', '/optimizer/simulate', none)).status).toBe(422);
    const filtered = await t.post('/optimizer/simulate', {
      source: { kind: 'bankroll', bankrollId: brl, bets: 50, filters: { status: 'won' } },
      seed: 3,
    });
    expect(filtered.highlighted.losses).toBe(0);
  });
  it('excluir balanço', async () => {
    expect((await t.req('DELETE', `/balancesheets/${sheet}`)).status).toBe(204);
    expect((await t.req('DELETE', `/balancesheets/${sheet}`)).status).toBe(404);
  });
});

describe('calculadoras e valores progressivos', () => {
  it.each([
    ['dutching', { total: 100, odds: [2, 4] }, { stakes: [66.67, 33.33], profit: 33.33 }],
    ['surebet', { total: 100, odds: [2.1, 2.1] }, { isArbitrage: true, guaranteedProfit: 5 }],
    [
      'bet-distribution',
      { odds: [1.5, 3], stakes: [100, 100] },
      { totalStaked: 200, minProfit: -50 },
    ],
    ['hedge', { preOdds: 3, preStake: 100, liveOdds: 2 }, { liveStake: 150, profit: 50 }],
    ['implied-probability', { odds: 1.5 }, { fractional: '1/2', american: -200 }],
    ['target-profit', { profit: 100, odds: 1.5 }, { stake: 200 }],
    ['roi', { profit: 520, staked: 4300 }, { roi: 0.12093 }],
    ['stake-percent', { capital: 1000, percent: 2 }, { stake: 20 }],
    ['payout', { odds: [1.9, 1.9] }, { payout: 0.95 }],
    ['kelly', { odds: 2, probability: 55, bankroll: 1000, fraction: 0.5 }, { stake: 50 }],
    ['odds-converter', { value: 2.5, from: 'decimal' }, { fractional: '3/2', american: 150 }],
  ])('%s', async (name, input, expected) => {
    const r = await t.post(`/calculators/${name}`, input);
    expect(r.name).toBe(name);
    expect(r.result).toMatchObject(expected);
  });
  it('lista, 404 e 422', async () => {
    expect((await t.get('/calculators')).data).toHaveLength(11);
    expect((await t.req('POST', '/calculators/nada', {})).status).toBe(404);
    const bad = await t.req('POST', '/calculators/dutching', { total: 100, odds: [1, 2] });
    expect(bad.status).toBe(422);
    expect(bad.body.error.message).toMatch(/maior que 1/);
    const conv = { value: 'x', from: 'fractional' };
    expect((await t.req('POST', '/calculators/odds-converter', conv)).status).toBe(422);
  });
  it('risings: CRUD, cadeia valor(n+1) = retorno(n), status por passo e reinício', async () => {
    const ex = await t.get('/risings/example');
    expect(ex.result.steps.map((s: any) => s.stake)).toEqual([100, 152, 243.2, 352.64, 532.4864]);
    const created = await t.req('POST', '/risings', {
      name: 'Progressão',
      initialStake: 100,
      steps: [{ odds: 2 }, { odds: 1.5 }, { odds: 2 }],
    });
    expect(created.status).toBe(201);
    const id = created.body.id;
    expect(created.body.result.steps.map((s: any) => s.return)).toEqual([200, 300, 600]);
    const won = await t.req('PATCH', `/risings/${id}`, {
      steps: [{ odds: 2, status: 'won' }, { odds: 1.5 }, { odds: 2 }],
    });
    expect(won.body.result).toMatchObject({ currentValue: 200, nextStep: 2, status: 'pending' });
    const lost = await t.req('PUT', `/risings/${id}`, {
      name: 'Progressão',
      initialStake: 100,
      steps: [
        { odds: 2, status: 'won' },
        { odds: 1.5, status: 'lost' },
      ],
    });
    expect(lost.body.result.status).toBe('lost');
    const restarted = await t.post(`/risings/${id}/restart`);
    expect(restarted.result.status).toBe('pending');
    expect(restarted.steps.every((s: any) => s.status === 'pending')).toBe(true);
    expect((await t.get('/risings')).total).toBeGreaterThanOrEqual(1);
    expect((await t.get(`/risings/${id}`)).name).toBe('Progressão');
    const badStep = { name: 'x', initialStake: 100, steps: [{ odds: 1 }] };
    expect((await t.req('POST', '/risings', badStep)).status).toBe(400);
    expect((await t.req('DELETE', `/risings/${id}`)).status).toBe(204);
    expect((await t.req('GET', `/risings/${id}`)).status).toBe(404);
  });
});

describe('configurações', () => {
  it('lê padrões e atualiza', async () => {
    const s = await t.get('/settings');
    expect(s).toMatchObject({
      language: 'pt-BR',
      oddsFormat: 'decimal',
      theme: 'dark',
      defaultCurrency: 'BRL',
    });
    const upd = await t.req('PATCH', '/settings', {
      language: 'en',
      oddsFormat: 'american',
      timeZone: 'America/Cuiaba',
      voidBreaksStreak: true,
    });
    expect(upd.body).toMatchObject({
      language: 'en',
      oddsFormat: 'american',
      timeZone: 'America/Cuiaba',
      voidBreaksStreak: true,
    });
    expect((await t.req('PUT', '/settings', { timeZone: 'Marte/Olimpo' })).status).toBe(400);
    const back = { language: 'pt-BR', oddsFormat: 'decimal', voidBreaksStreak: false };
    expect((await t.req('PUT', '/settings', back)).body.language).toBe('pt-BR');
    expect((await t.get('/meta')).bets).toBeGreaterThan(1000);
  });
});
