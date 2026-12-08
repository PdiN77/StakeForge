import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { iso, makeApp, type TestApp } from './helpers.js';

let t: TestApp;
let bankrollId: number;
beforeAll(async () => {
  t = await makeApp();
});
afterAll(() => t.close());

describe('bankrolls', () => {
  it('cria, lê, edita e lista com resumo', async () => {
    const r = await t.req('POST', '/bankrolls', {
      name: 'Principal',
      currency: 'BRL',
      initialBankroll: 1000,
      unitMode: 'percent',
      unitValue: 2,
      stakeLimitPct: 10,
    });
    expect(r.status).toBe(201);
    bankrollId = r.body.id;
    expect(r.body.summary).toMatchObject({
      betCount: 0,
      roi: null,
      progression: null,
      currentCapital: 1000,
      unitValue: 20,
    });
    const patched = await t.req('PATCH', `/bankrolls/${bankrollId}`, { description: 'teste' });
    expect(patched.body.description).toBe('teste');
    const put = await t.req('PUT', `/bankrolls/${bankrollId}`, {
      name: 'Principal',
      currency: 'BRL',
      initialBankroll: 1000,
    });
    expect(put.status).toBe(200);
    const list = await t.get('/bankrolls');
    expect(list.total).toBe(1);
    expect((await t.get(`/bankrolls/${bankrollId}`)).name).toBe('Principal');
  });
  it('valida e devolve erros padronizados', async () => {
    const bad = await t.req('POST', '/bankrolls', { name: '' });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatchObject({ code: 'validation_error' });
    expect(bad.body.error.details[0].path).toBe('name');
    const nf = await t.req('GET', '/bankrolls/999');
    expect(nf.status).toBe(404);
    expect(nf.body.error.code).toBe('not_found');
    expect((await t.req('GET', '/nao-existe')).status).toBe(404);
    expect(
      (
        await t.req('POST', '/bankrolls', '{oops', {
          headers: { 'content-type': 'application/json' },
        })
      ).status,
    ).toBe(400);
  });
  it('arquiva e filtra arquivados', async () => {
    const b = await t.post('/bankrolls', { name: 'Velho' });
    await t.req('PATCH', `/bankrolls/${b.id}`, { archived: true });
    expect((await t.get('/bankrolls?archived=true')).total).toBe(1);
    expect((await t.get('/bankrolls?archived=false')).total).toBe(1);
    expect((await t.req('DELETE', `/bankrolls/${b.id}`)).status).toBe(204);
    expect((await t.req('DELETE', `/bankrolls/${b.id}`)).status).toBe(404);
  });

  it('persiste o formato de cotação e mantém o capital coerente com a divisão por casa', async () => {
    const a = await t.post('/bookmakers', { name: 'Casa da divisão A' });
    const b = await t.post('/bookmakers', { name: 'Casa da divisão B' });
    const allocation = [
      { bookmakerId: a.id, amount: 17.91 },
      { bookmakerId: b.id, amount: 23.08 },
    ];
    const bankroll = await t.post('/bankrolls', {
      name: 'Capital dividido',
      oddsFormat: 'american',
      initialCapitalByBookmaker: allocation,
    });
    const path = `/bankrolls/${bankroll.id}`;
    expect(await t.get(path)).toMatchObject({
      oddsFormat: 'american',
      initialBankroll: 40.99,
      initialCapitalByBookmaker: allocation,
      summary: { currentCapital: 40.99 },
    });
    expect(
      (await t.req('PATCH', path, { initialCapitalByBookmaker: [allocation[0], allocation[0]] }))
        .status,
    ).toBe(400);
    expect(
      (await t.req('PATCH', path, { name: 'Capital dividido renomeado' })).body.initialBankroll,
    ).toBe(40.99);
    expect((await t.req('PATCH', path, { initialBankroll: 50 })).body).toMatchObject({
      initialBankroll: 50,
      initialCapitalByBookmaker: null,
      oddsFormat: 'american',
    });
    await t.req('DELETE', path);
    await t.req('DELETE', `/bookmakers/${a.id}`);
    await t.req('DELETE', `/bookmakers/${b.id}`);
  });
});

describe('apostas', () => {
  it('cria simples e calcula lucro/resultado', async () => {
    const won = await t.req('POST', `/bankrolls/${bankrollId}/bets`, {
      status: 'won',
      odds: 2,
      stake: 100,
      placedAt: iso(1),
      event: 'Flamengo x Grêmio',
      probability: 55,
      closingOdds: 1.9,
    });
    expect(won.status).toBe(201);
    expect(won.body).toMatchObject({ profit: 100, outcome: 'win', type: 'single' });
    const lost = await t.post(`/bankrolls/${bankrollId}/bets`, {
      status: 'lost',
      odds: 3,
      stake: 50,
      placedAt: iso(2),
    });
    expect(lost.profit).toBe(-50);
    const pend = await t.post(`/bankrolls/${bankrollId}/bets`, {
      odds: 5.26,
      stake: 250,
      placedAt: iso(3),
      event: 'Palmeiras campeão',
    });
    expect(pend).toMatchObject({ status: 'pending', profit: 0 });
    const co = await t.post(`/bankrolls/${bankrollId}/bets`, {
      status: 'cashout',
      cashoutValue: 130,
      odds: 2.5,
      stake: 100,
      placedAt: iso(4),
    });
    expect(co).toMatchObject({ profit: 30, outcome: 'cashout_pos' });
  });
  it('regras: odd > 1, stake > 0, data válida, cashout com valor', async () => {
    const base = `/bankrolls/${bankrollId}/bets`;
    expect((await t.req('POST', base, { odds: 1, stake: 10 })).status).toBe(400);
    expect((await t.req('POST', base, { odds: 2, stake: 0 })).status).toBe(400);
    expect((await t.req('POST', base, { odds: 2, stake: 10, placedAt: 'ontem' })).status).toBe(400);
    const noOdds = await t.req('POST', base, { stake: 10 });
    expect(noOdds.status).toBe(422);
    expect(noOdds.body.error.code).toBe('unprocessable');
    expect((await t.req('POST', base, { odds: 2, stake: 10, status: 'cashout' })).status).toBe(422);
    expect((await t.req('POST', '/bankrolls/999/bets', { odds: 2, stake: 10 })).status).toBe(404);
  });
  it('múltipla: odd = produto; status derivado das seleções; void vira odd 1', async () => {
    const m = await t.post(`/bankrolls/${bankrollId}/bets`, {
      type: 'multiple',
      stake: 10,
      placedAt: iso(5),
      selections: [
        { odds: 2, status: 'won', event: 'A x B' },
        { odds: 1.5, status: 'won' },
        { odds: 3, status: 'void' },
      ],
    });
    expect(m.odds).toBe(9);
    expect(m.status).toBe('won');
    expect(m.profit).toBe(20);
    const one = await t.req('POST', `/bankrolls/${bankrollId}/bets`, {
      type: 'multiple',
      stake: 10,
      selections: [{ odds: 2 }],
    });
    expect(one.status).toBe(422);
    const pend = await t.post(`/bankrolls/${bankrollId}/bets`, {
      type: 'multiple',
      stake: 10,
      placedAt: iso(5, 13),
      selections: [{ odds: 2 }, { odds: 2 }],
    });
    expect(pend.status).toBe('pending');
    const settled = await t.req('PATCH', `/bets/${pend.id}`, { status: 'won' });
    expect(settled.body).toMatchObject({ status: 'won', profit: 30 });
    expect(settled.body.selections.every((s: any) => s.status === 'won')).toBe(true);
    const lost = await t.req('PATCH', `/bets/${pend.id}`, {
      selections: [
        { odds: 2, status: 'won' },
        { odds: 2, status: 'lost' },
      ],
    });
    expect(lost.body).toMatchObject({ status: 'lost', profit: -10 });
    await t.req('DELETE', `/bets/${pend.id}`);
  });
  it('sistema 2/3: resultado por combinação', async () => {
    const s = await t.post(`/bankrolls/${bankrollId}/bets`, {
      type: 'system',
      stake: 30,
      systemSizes: [2],
      systemLabel: '2/3',
      placedAt: iso(6),
      selections: [
        { odds: 2, status: 'won' },
        { odds: 3, status: 'won' },
        { odds: 4, status: 'lost' },
      ],
    });
    expect(s).toMatchObject({ status: 'won', profit: 30, outcome: 'win', systemLabel: '2/3' });
    expect(
      (
        await t.req('POST', `/bankrolls/${bankrollId}/bets`, {
          type: 'system',
          stake: 30,
          selections: [{ odds: 2 }, { odds: 3 }],
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await t.req('POST', `/bankrolls/${bankrollId}/bets`, {
          type: 'system',
          stake: 30,
          systemSizes: [3],
          selections: [{ odds: 2 }, { odds: 3 }],
        })
      ).status,
    ).toBe(422);
  });
  it('lê, edita, duplica e remove', async () => {
    const b = await t.post(`/bankrolls/${bankrollId}/bets`, {
      odds: 2,
      stake: 10,
      placedAt: iso(7),
    });
    expect((await t.get(`/bets/${b.id}`)).id).toBe(b.id);
    const upd = await t.req('PATCH', `/bets/${b.id}`, {
      status: 'half_won',
      comment: 'meio green',
    });
    expect(upd.body).toMatchObject({ profit: 5, outcome: 'half_win', comment: 'meio green' });
    expect((await t.req('PUT', `/bets/${b.id}`, { status: 'lost' })).body.profit).toBe(-10);
    const dup = await t.req('POST', `/bets/${b.id}/duplicate`);
    expect(dup.status).toBe(201);
    expect(dup.body.id).not.toBe(b.id);
    expect((await t.req('DELETE', `/bets/${dup.body.id}`)).status).toBe(204);
    expect((await t.req('DELETE', `/bets/${b.id}`)).status).toBe(204);
    expect((await t.req('GET', `/bets/${b.id}`)).status).toBe(404);
  });
  it('Idempotency-Key: repetir o POST não duplica', async () => {
    const headers = { 'idempotency-key': 'abc-123' };
    const body = { odds: 1.8, stake: 20, placedAt: iso(8), status: 'won' };
    const first = await t.req('POST', `/bankrolls/${bankrollId}/bets`, body, { headers });
    const again = await t.req('POST', `/bankrolls/${bankrollId}/bets`, body, { headers });
    expect(first.status).toBe(201);
    expect(again.status).toBe(201);
    expect(again.headers['idempotent-replay']).toBe('true');
    expect(again.body.id).toBe(first.body.id);
    const list = await t.get(`/bankrolls/${bankrollId}/bets?oddsMin=1.8&oddsMax=1.8`);
    expect(list.total).toBe(1);
  });
  it('lista: paginação, total, ordenação e totais por mês', async () => {
    const p1 = await t.get(`/bankrolls/${bankrollId}/bets?limit=3&page=1`);
    expect(p1.data).toHaveLength(3);
    expect(p1.total).toBe(7);
    expect(p1.limit).toBe(3);
    expect(p1.data[0].placedAt > p1.data[1].placedAt).toBe(true);
    expect(p1.months).toEqual([{ month: '2026-06', bets: 7, profit: 146, staked: 310 }]);
    const p3 = await t.get(`/bankrolls/${bankrollId}/bets?limit=3&page=3`);
    expect(p3.data).toHaveLength(1);
    const asc = await t.get(`/bankrolls/${bankrollId}/bets?sort=odds&order=asc`);
    expect(asc.data[0].odds).toBe(1.8);
    const byProfit = await t.get(`/bankrolls/${bankrollId}/bets?sort=profit&order=desc`);
    expect(byProfit.data[0].profit).toBe(100);
    expect((await t.req('GET', `/bankrolls/${bankrollId}/bets?limit=0`)).status).toBe(400);
  });
  it('filtros afetam lista, estatísticas, curva e calendário', async () => {
    const won = await t.get(`/bankrolls/${bankrollId}/bets?status=won`);
    expect(won.total).toBe(4);
    expect((await t.get(`/bankrolls/${bankrollId}/bets?status=won,lost`)).total).toBe(5);
    expect((await t.get(`/bankrolls/${bankrollId}/bets?search=flamengo`)).total).toBe(1);
    expect((await t.get(`/bankrolls/${bankrollId}/bets?type=multiple,system`)).total).toBe(2);
    expect((await t.get(`/bankrolls/${bankrollId}/bets?from=2026-06-04&to=2026-06-06`)).total).toBe(
      3,
    );
    expect((await t.get(`/bankrolls/${bankrollId}/bets?day=2026-06-01&timeZone=UTC`)).total).toBe(
      1,
    );
    const all = await t.get(`/bankrolls/${bankrollId}/stats`);
    const filtered = await t.get(`/bankrolls/${bankrollId}/stats?status=won`);
    expect(all.filtered).toBe(false);
    expect(filtered.filtered).toBe(true);
    expect(filtered.betCount).toBe(4);
    expect(filtered.profit).toBe(166);
    expect(filtered.profit).not.toBe(all.profit);
    const curve = await t.get(`/bankrolls/${bankrollId}/equity-curve?status=won`);
    expect(curve.points[curve.points.length - 1].profit).toBe(166);
    const cal = await t.get(
      `/bankrolls/${bankrollId}/calendar?month=2026-06&status=lost&timeZone=UTC`,
    );
    expect(cal.bets).toBe(1);
    expect(cal.profit).toBe(-50);
  });
});

describe('estatísticas, curva e calendário', () => {
  it('stats com a taxa de acerto única e status somando o total', async () => {
    const s = await t.get(`/bankrolls/${bankrollId}/stats`);
    expect(s.betCount).toBe(7);
    expect(s.pendingCount).toBe(1);
    expect(Object.values(s.byOutcome as Record<string, number>).reduce((a, b) => a + b, 0)).toBe(
      s.betCount,
    );
    expect(s.totalStaked).toBe(310);
    expect(s.profit).toBe(146);
    expect(s.roi).toBeCloseTo(146 / 310, 10);
    expect(s.progression).toBeCloseTo(0.146, 10);
    expect(s.openStake).toBe(250);
    expect(s.currentCapital).toBe(896);
    expect(s.hitRate).toBeCloseTo(5 / 6, 10);
    expect(s.currency).toBe('BRL');
    expect(s.clvCount).toBe(1);
  });
  it('curva de capital e calendário', async () => {
    const c = await t.get(`/bankrolls/${bankrollId}/equity-curve?points=100`);
    expect(c.points[0]).toMatchObject({ profit: 0, capital: 1000 });
    expect(c.points[c.points.length - 1]).toMatchObject({ profit: 146, capital: 1146 });
    const cal = await t.get(`/bankrolls/${bankrollId}/calendar?month=2026-06&timeZone=UTC`);
    expect(cal.days).toHaveLength(30);
    expect(cal.days[0]).toMatchObject({ date: '2026-06-01', bets: 1, profit: 100 });
    expect(cal.profit).toBe(146);
    expect(cal.bets).toBe(7);
    expect((await t.req('GET', `/bankrolls/${bankrollId}/calendar?month=2026-13`)).status).toBe(
      400,
    );
    expect((await t.get(`/bankrolls/${bankrollId}/calendar`)).days.length).toBeGreaterThan(27);
  });
});

describe('depósitos e retiradas', () => {
  it('pagina apostas e transações juntas sem incluir depósitos no lucro', async () => {
    const b = await t.post('/bankrolls', { name: 'Extrato isolado', initialBankroll: 1000 });
    const bookmaker = await t.post('/bookmakers', { name: 'Casa do extrato' });
    const bet = await t.post(`/bankrolls/${b.id}/bets`, {
      event: 'Jogo de teste',
      placedAt: iso(3),
      odds: 2,
      stake: 25,
      status: 'won',
    });
    const tx = await t.post(`/bankrolls/${b.id}/transactions`, {
      type: 'deposit',
      amount: 30,
      date: iso(4),
      note: 'Movimento do extrato',
      bookmakerId: bookmaker.id,
    });
    const path = `/bankrolls/${b.id}/bets`;
    const first = await t.get(`${path}?includeTransactions=true&limit=1`);
    expect(first).toMatchObject({ total: 2, transactionCount: 1, data: [], transactions: [tx] });
    expect(first.months[0].profit).toBe(25);
    const second = await t.get(`${path}?includeTransactions=true&limit=1&page=2`);
    expect(second).toMatchObject({ total: 2, data: [{ id: bet.id }], transactions: [] });
    const deposits = await t.get(`${path}?includeTransactions=true&transactionType=deposit`);
    expect(deposits).toMatchObject({ total: 1, data: [], transactions: [tx], months: [] });
    const withdrawals = await t.get(`${path}?includeTransactions=true&transactionType=withdrawal`);
    expect(withdrawals).toMatchObject({ total: 0, data: [], transactions: [] });
    expect((await t.get(`/bankrolls/${b.id}/stats?transactionType=deposit`)).profit).toBe(0);
    expect(
      (await t.get(`${path}?includeTransactions=true&transactionType=deposit&from=2026-06-05`))
        .total,
    ).toBe(0);
    expect((await t.get(path)).total).toBe(1);
    await t.req('PATCH', `/bankrolls/${b.id}/transactions/${tx.id}`, {
      type: 'withdrawal',
      amount: 10,
    });
    expect((await t.get(`/bankrolls/${b.id}/stats`)).currentCapital).toBe(1015);
    expect((await t.req('DELETE', `/bookmakers/${bookmaker.id}`)).status).toBe(204);
    expect((await t.get(`/bankrolls/${b.id}/transactions`)).data[0].bookmakerId).toBeNull();
    await t.req('DELETE', `/bankrolls/${b.id}`);
  });

  it('entram no capital e no TWR, não no lucro/ROI', async () => {
    const before = await t.get(`/bankrolls/${bankrollId}/stats`);
    const dep = await t.req('POST', `/bankrolls/${bankrollId}/transactions`, {
      type: 'deposit',
      amount: 500,
      date: iso(3, 18),
    });
    expect(dep.status).toBe(201);
    const wd = await t.post(`/bankrolls/${bankrollId}/transactions`, {
      type: 'withdrawal',
      amount: 200,
      date: iso(9),
    });
    const after = await t.get(`/bankrolls/${bankrollId}/stats`);
    expect(after.profit).toBe(before.profit);
    expect(after.roi).toBe(before.roi);
    expect(after.currentCapital).toBe(before.currentCapital + 300);
    expect(after.deposits).toBe(500);
    expect(after.withdrawals).toBe(200);
    expect(after.twr).not.toBe(before.twr);
    const list = await t.get(`/bankrolls/${bankrollId}/transactions`);
    expect(list.total).toBe(2);
    const upd = await t.req('PATCH', `/bankrolls/${bankrollId}/transactions/${wd.id}`, {
      amount: 100,
      date: iso(9, 13),
    });
    expect(upd.body.amount).toBe(100);
    expect(
      (await t.req('POST', `/bankrolls/${bankrollId}/transactions`, { type: 'deposit', amount: 0 }))
        .status,
    ).toBe(400);
    expect((await t.req('DELETE', `/bankrolls/${bankrollId}/transactions/${wd.id}`)).status).toBe(
      204,
    );
    expect((await t.req('DELETE', `/bankrolls/${bankrollId}/transactions/${wd.id}`)).status).toBe(
      404,
    );
    expect(
      (await t.req('DELETE', `/bankrolls/${bankrollId}/transactions/${dep.body.id}`)).status,
    ).toBe(204);
  });
});

describe('em massa', () => {
  it('cria, edita, liquida e remove em massa', async () => {
    const created = await t.req('POST', '/bets/bulk', {
      action: 'create',
      bets: [1, 2, 3].map((i) => ({
        bankrollId,
        odds: 2,
        stake: 10,
        placedAt: iso(20 + i),
        event: `Lote ${i}`,
      })),
    });
    expect(created.status).toBe(201);
    expect(created.body.count).toBe(3);
    const ids = created.body.data.map((b: any) => b.id);
    const edited = await t.post('/bets/bulk', {
      action: 'update',
      ids,
      patch: { comment: 'em massa', stake: 20 },
    });
    expect(edited.data.every((b: any) => b.comment === 'em massa' && b.stake === 20)).toBe(true);
    const settled = await t.post('/bets/bulk', { action: 'settle', ids, status: 'won' });
    expect(settled.data.every((b: any) => b.profit === 20)).toBe(true);
    const cash = await t.post('/bets/bulk', {
      action: 'settle',
      ids: [ids[0]],
      status: 'cashout',
      cashoutValue: 25,
    });
    expect(cash.data[0].profit).toBe(5);
    const missing = await t.req('POST', '/bets/bulk', {
      action: 'settle',
      ids: [...ids, 99999],
      status: 'lost',
    });
    expect(missing.status).toBe(422);
    expect(missing.body.error.details.missing).toEqual([99999]);
    expect((await t.get(`/bets/${ids[1]}`)).status).toBe('won');
    const del = await t.post('/bets/bulk', { action: 'delete', ids });
    expect(del.count).toBe(3);
    expect((await t.get(`/bankrolls/${bankrollId}/bets`)).total).toBe(7);
    expect((await t.req('POST', '/bets/bulk', { action: 'nope' })).status).toBe(400);
  });
});

describe('duplicar bankroll e listagem global', () => {
  it('duplica com apostas', async () => {
    const dup = await t.req('POST', `/bankrolls/${bankrollId}/duplicate`, {});
    expect(dup.status).toBe(201);
    expect(dup.body.name).toBe('Principal (cópia)');
    expect(dup.body.summary.betCount).toBe(7);
    const all = await t.get('/bets?limit=500');
    expect(all.total).toBe(14);
    const one = await t.get(`/bets?bankrollId=${dup.body.id}&status=won`);
    expect(one.total).toBe(4);
    const empty = await t.post(`/bankrolls/${bankrollId}/duplicate`, {
      name: 'Vazio',
      withBets: false,
    });
    expect(empty.summary.betCount).toBe(0);
    await t.req('DELETE', `/bankrolls/${dup.body.id}`);
    await t.req('DELETE', `/bankrolls/${empty.id}`);
  });
});
