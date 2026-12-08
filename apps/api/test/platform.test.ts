import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseCsv, parseDate, parseNumber, parseStatus, suggestMapping } from '../src/io.js';
import { seedDemo } from '../src/seed.js';
import { iso, makeApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await makeApp();
});
afterAll(() => t.close());

const octet = { headers: { 'content-type': 'application/octet-stream' } };

describe('autenticação por chave e escopos', () => {
  const remote = { remoteAddress: '203.0.113.9' };
  let readKey: string;
  let writeKey: string;
  let writeId: number;
  it('cria chaves; o segredo aparece só na criação e é guardado com hash', async () => {
    const r = await t.req('POST', '/api-keys', { name: 'Leitura', scopes: ['read'] });
    expect(r.status).toBe(201);
    readKey = r.body.key;
    expect(readKey).toMatch(/^sf_/);
    const w = await t.post('/api-keys', { name: 'Escrita', scopes: ['read', 'write'] });
    writeKey = w.key;
    writeId = w.id;
    const list = await t.get('/api-keys');
    expect(list.total).toBe(2);
    expect(JSON.stringify(list)).not.toContain(readKey);
    expect(list.data[0]).not.toHaveProperty('hash');
    const stored = t.app.ctx.store.sqlite.prepare('SELECT hash FROM api_keys').all() as {
      hash: string;
    }[];
    expect(stored.every((s) => /^[0-9a-f]{64}$/.test(s.hash))).toBe(true);
  });
  it('localhost sem chave passa; remoto sem chave → 401', async () => {
    expect((await t.req('GET', '/bankrolls')).status).toBe(200);
    const r = await t.req('GET', '/bankrolls', undefined, remote);
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe('unauthorized');
  });
  it('chave inválida → 401, mesmo de localhost', async () => {
    const bad = { headers: { 'x-api-key': 'sf_errada' } };
    expect((await t.req('GET', '/bankrolls', undefined, bad)).status).toBe(401);
  });
  it('escopo read lê e não escreve (403); write escreve', async () => {
    const h = (key: string) => ({ ...remote, headers: { 'x-api-key': key } });
    expect((await t.req('GET', '/bankrolls', undefined, h(readKey))).status).toBe(200);
    const denied = await t.req('POST', '/bankrolls', { name: 'Remoto' }, h(readKey));
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('forbidden');
    const ok = await t.req('POST', '/bankrolls', { name: 'Remoto' }, h(writeKey));
    expect(ok.status).toBe(201);
    const keys = await t.get('/api-keys');
    expect(keys.data.find((k: any) => k.id === writeId).lastUsedAt).toBeTruthy();
  });
  it('chave revogada → 401', async () => {
    expect((await t.req('DELETE', `/api-keys/${writeId}`)).status).toBe(204);
    const h = { ...remote, headers: { 'x-api-key': writeKey } };
    expect((await t.req('GET', '/bankrolls', undefined, h)).status).toBe(401);
    expect((await t.req('DELETE', '/api-keys/99999')).status).toBe(404);
  });
  it('CORS configurável', async () => {
    const res = await t.app.inject({
      method: 'OPTIONS',
      url: '/api/v1/bankrolls',
      headers: { origin: 'http://example.test', 'access-control-request-method': 'GET' },
    });
    expect(res.headers['access-control-allow-origin']).toBe('http://example.test');
  });
});

describe('webhooks (servidor fake)', () => {
  let server: Server;
  let url: string;
  const received: { headers: Record<string, any>; body: string }[] = [];
  let failures = 0;
  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        received.push({ headers: req.headers, body });
        if (req.url === '/flaky' && failures < 2) {
          failures++;
          res.statusCode = 500;
        } else if (req.url === '/down') res.statusCode = 503;
        res.end('ok');
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise((r) => server.close(r)));

  it('entrega eventos de aposta com assinatura HMAC-SHA256', async () => {
    const hook = await t.req('POST', '/webhooks', {
      url: `${url}/ok`,
      events: ['bet.created', 'bet.updated', 'bet.settled', 'bet.deleted', 'bankroll.updated'],
      secret: 'segredo-de-teste',
    });
    expect(hook.status).toBe(201);
    const b = await t.post('/bankrolls', { name: 'Hooks' });
    const bet = await t.post(`/bankrolls/${b.id}/bets`, { odds: 2, stake: 10 });
    await t.req('PATCH', `/bets/${bet.id}`, { status: 'won' });
    await t.req('PATCH', `/bankrolls/${b.id}`, { description: 'x' });
    await t.req('DELETE', `/bets/${bet.id}`);
    await t.app.ctx.hooks.flush();
    const events = received.map((r) => r.headers['x-stakeforge-event']);
    expect(events.sort()).toEqual([
      'bankroll.updated',
      'bet.created',
      'bet.deleted',
      'bet.settled',
      'bet.updated',
    ]);
    for (const r of received) {
      const expected =
        'sha256=' + createHmac('sha256', 'segredo-de-teste').update(r.body).digest('hex');
      expect(r.headers['x-stakeforge-signature']).toBe(expected);
    }
    const settled = JSON.parse(
      received.find((r) => r.headers['x-stakeforge-event'] === 'bet.settled')!.body,
    );
    expect(settled.data).toMatchObject({ id: bet.id, status: 'won', profit: 10 });
    const log = await t.get(`/webhooks/${hook.body.id}/deliveries`);
    expect(log.total).toBe(5);
    expect(log.data.every((d: any) => d.success && d.statusCode === 200 && d.attempt === 1)).toBe(
      true,
    );
    await t.req('DELETE', `/webhooks/${hook.body.id}`);
  });
  it('até 3 tentativas com backoff; log registra cada uma', async () => {
    received.length = 0;
    const flaky = await t.post('/webhooks', { url: `${url}/flaky`, events: ['bet.created'] });
    const down = await t.post('/webhooks', { url: `${url}/down`, events: ['bet.created'] });
    expect(flaky.secret).toMatch(/^whsec_/);
    const b = await t.post('/bankrolls', { name: 'Hooks 2' });
    await t.post(`/bankrolls/${b.id}/bets`, { odds: 2, stake: 10 });
    await t.app.ctx.hooks.flush();
    const f = await t.get(`/webhooks/${flaky.id}/deliveries`);
    expect(f.data.map((d: any) => [d.attempt, d.success]).reverse()).toEqual([
      [1, false],
      [2, false],
      [3, true],
    ]);
    const d = await t.get(`/webhooks/${down.id}/deliveries`);
    expect(d.total).toBe(3);
    expect(d.data.every((x: any) => !x.success && x.error === 'HTTP 503')).toBe(true);
    const paused = await t.req('PATCH', `/webhooks/${down.id}`, { active: false });
    expect(paused.body.active).toBe(false);
    await t.post(`/bankrolls/${b.id}/bets`, { odds: 2, stake: 10 });
    await t.app.ctx.hooks.flush();
    expect((await t.get(`/webhooks/${down.id}/deliveries`)).total).toBe(3);
    const ping = await t.post(`/webhooks/${flaky.id}/test`);
    expect(ping).toMatchObject({ success: true, statusCode: 200 });
    const list = await t.get('/webhooks');
    expect(list.events).toContain('bet.settled');
    const ftp = { url: 'ftp://x', events: ['bet.created'] };
    expect((await t.req('POST', '/webhooks', ftp)).status).toBe(400);
    expect((await t.req('POST', '/webhooks', { url, events: [] })).status).toBe(400);
    for (const h of list.data) await t.req('DELETE', `/webhooks/${h.id}`);
    expect((await t.req('DELETE', `/webhooks/${flaky.id}`)).status).toBe(404);
  });
});

describe('import/export', () => {
  let id: number;
  const csv = [
    'Data;Evento;Esporte;Liga;Casa;Odd;Valor;Resultado;Tipster',
    '01/06/2026 15:00;Flamengo x Grêmio;Futebol;Brasileirão;Bet365;1,90;100,00;Ganha;KingPanda',
    '02/06/2026 20:30;"Lakers x Clippers; Over 224,5";Basquete;NBA;Betano;2,10;50;Perdida;',
    '03/06/2026;Sinner x Alcaraz;Tênis;ATP;Bet365;1,50;R$ 1.200,50;Pendente;',
    '04/06/2026;Linha ruim;Futebol;;Bet365;0,90;10;Ganha;',
    '05/06/2026;Status estranho;Futebol;;Bet365;2;10;Talvez;',
  ].join('\n');
  it('parsers', () => {
    expect(parseCsv('a,b\n"x,1","y ""z"""\r\n\n')).toEqual([
      ['a', 'b'],
      ['x,1', 'y "z"'],
    ]);
    expect(parseCsv('a\tb\n1\t2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(parseNumber('1.234,56')).toBe(1234.56);
    expect(parseNumber('1,234.56')).toBe(1234.56);
    expect(parseNumber('R$ 10,5')).toBe(10.5);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
    expect(parseDate('01/06/2026 15:00')).toBe('2026-06-01T15:00:00.000Z');
    expect(parseDate('06/13/2026')).toBe('2026-06-13T00:00:00.000Z');
    expect(parseDate('06/01/2026', 'mdy')).toBe('2026-06-01T00:00:00.000Z');
    expect(parseDate('2026-06-01 10:00', 'auto', -240)).toBe('2026-06-01T14:00:00.000Z');
    expect(parseDate('2026-06-01T10:00:00Z')).toBe('2026-06-01T10:00:00.000Z');
    expect(parseDate('32/13/2026')).toBeNull();
    expect(parseDate('nada')).toBeNull();
    expect(parseStatus('GREEN')).toBe('won');
    expect(parseStatus('Meio ganha')).toBe('half_won');
    expect(parseStatus('')).toBe('pending');
    expect(parseStatus('talvez')).toBeNull();
    expect(suggestMapping(['Data', 'Odd', 'Valor', 'Liga', 'Resultado'])).toMatchObject({
      placedAt: 'Data',
      odds: 'Odd',
      stake: 'Valor',
      competition: 'Liga',
      status: 'Resultado',
    });
  });
  it('pré-visualização (dryRun) sugere mapeamento e aponta erros por linha', async () => {
    await t.req('PATCH', '/settings', { timeZone: 'UTC' });
    id = (await t.post('/bankrolls', { name: 'Importado', currency: 'BRL', initialBankroll: 1000 }))
      .id;
    const p = await t.req('POST', `/bankrolls/${id}/import`, {
      filename: 'apostas.csv',
      content: csv,
      dryRun: true,
    });
    expect(p.status).toBe(200);
    expect(p.body.dryRun).toBe(true);
    expect(p.body.imported).toBe(0);
    expect(p.body.headers).toHaveLength(9);
    expect(p.body.mapping).toMatchObject({
      placedAt: 'Data',
      event: 'Evento',
      sport: 'Esporte',
      competition: 'Liga',
      bookmaker: 'Casa',
      odds: 'Odd',
      stake: 'Valor',
      status: 'Resultado',
      tipster: 'Tipster',
    });
    expect(p.body.totalRows).toBe(5);
    expect(p.body.validRows).toBe(3);
    expect(p.body.errors.map((e: any) => e.row)).toEqual([5, 6]);
    expect(p.body.preview[1]).toMatchObject({
      event: 'Lakers x Clippers; Over 224,5',
      odds: 2.1,
      status: 'lost',
      bookmaker: 'Betano',
    });
    expect(p.body.preview[2].stake).toBe(1200.5);
    expect((await t.get(`/bankrolls/${id}/bets`)).total).toBe(0);
  });
  it('importa as linhas válidas e cria cadastros que faltam', async () => {
    const r = await t.req('POST', `/bankrolls/${id}/import`, {
      filename: 'apostas.csv',
      content: csv,
    });
    expect(r.status).toBe(201);
    expect(r.body.imported).toBe(3);
    expect(r.body.errorCount).toBe(2);
    expect(r.body.created).toMatchObject({ competition: 3, bookmaker: 2, tipster: 1 });
    const bets = await t.get(`/bankrolls/${id}/bets?sort=placedAt&order=asc`);
    expect(bets.total).toBe(3);
    expect(bets.data[0]).toMatchObject({
      placedAt: '2026-06-01T15:00:00.000Z',
      odds: 1.9,
      stake: 100,
      status: 'won',
      profit: 90,
    });
    expect(bets.data[0].tipsterId).toBeTruthy();
    expect((await t.get(`/bankrolls/${id}/stats`)).profit).toBe(40);
  });
  it('mapeamento manual e colunas obrigatórias', async () => {
    const custom = 'quando,k,grana\n2026-06-10,2.5,30';
    const miss = await t.post(`/bankrolls/${id}/import`, { content: custom });
    expect(miss.missingFields).toEqual(['odds', 'stake']);
    expect(miss.imported).toBe(0);
    const ok = await t.post(`/bankrolls/${id}/import`, {
      content: custom,
      mapping: { placedAt: 'quando', odds: 'k', stake: 'grana' },
    });
    expect(ok.imported).toBe(1);
    const wrong = { content: custom, mapping: { odds: 'nao-existe' } };
    expect((await t.req('POST', `/bankrolls/${id}/import`, wrong)).status).toBe(422);
    expect((await t.req('POST', `/bankrolls/${id}/import`, {})).status).toBe(400);
    expect((await t.req('POST', `/bankrolls/${id}/import`, { content: '' })).status).toBe(422);
  });
  it('exporta CSV e XLSX; o export reimporta sem perdas (ida e volta)', async () => {
    await t.post(`/bankrolls/${id}/bets`, {
      type: 'multiple',
      stake: 10,
      placedAt: iso(12),
      selections: [
        { odds: 2, status: 'won', event: 'A x B' },
        { odds: 1.5, status: 'won' },
      ],
    });
    const before = await t.get(`/bankrolls/${id}/stats`);
    const exp = await t.req('GET', `/bankrolls/${id}/export?format=csv`);
    expect(exp.status).toBe(200);
    expect(exp.headers['content-type']).toContain('text/csv');
    expect(exp.headers['content-disposition']).toContain('Importado.csv');
    const text = exp.raw.toString('utf8');
    expect(text.split('\r\n')[0]).toContain('Data da aposta,Data do evento,Evento');
    expect(text).toContain('"Lakers x Clippers; Over 224,5"');
    const copy = (await t.post('/bankrolls', { name: 'Reimportado', initialBankroll: 1000 })).id;
    const back = await t.post(`/bankrolls/${copy}/import`, { content: text });
    expect(back.errors).toEqual([]);
    expect(back.imported).toBe(5);
    expect(back.errorCount).toBe(0);
    const after = await t.get(`/bankrolls/${copy}/stats`);
    for (const k of ['betCount', 'profit', 'totalStaked', 'roi', 'hitRate', 'pendingCount']) {
      expect(after[k], k).toBe(before[k]);
    }
    expect((await t.get(`/bankrolls/${copy}/bets?type=multiple`)).data[0].selections).toHaveLength(
      2,
    );

    const xlsx = await t.req('GET', `/bankrolls/${id}/export?format=xlsx&status=won`);
    expect(xlsx.headers['content-type']).toContain('spreadsheetml');
    expect(xlsx.headers['content-disposition']).toContain('-filtrado.xlsx');
    expect(xlsx.raw.subarray(0, 2).toString()).toBe('PK');
    const third = (await t.post('/bankrolls', { name: 'Do Excel' })).id;
    const fromXlsx = await t.post(`/bankrolls/${third}/import`, {
      filename: 'x.xlsx',
      contentBase64: xlsx.raw.toString('base64'),
    });
    expect(fromXlsx.imported).toBe(2);
    const junk = { format: 'xlsx', contentBase64: 'AAAA' };
    expect((await t.req('POST', `/bankrolls/${third}/import`, junk)).status).toBe(400);
  });

  it('preserva Lay, comissão fixa, bônus e Each-Way ao reimportar CSV e XLSX', async () => {
    const source = (await t.post('/bankrolls', { name: 'Ajustes exportados' })).id;
    const placements = [
      { event: 'Lay', odds: 2.5, stake: 30, status: 'lost', adjustments: { side: 'lay' } },
      {
        event: 'Back com ajustes',
        odds: 2.5,
        stake: 40,
        status: 'won',
        adjustments: { side: 'back', commissionAmount: 5, commissionBasis: 'profit', winBonus: 10 },
      },
      {
        event: 'Vitória Each-Way',
        odds: 3.5,
        stake: 20,
        status: 'won',
        adjustments: { eachWayReturn: 56.4 },
      },
    ];
    for (const placement of placements)
      await t.post(`/bankrolls/${source}/bets`, { ...placement, placedAt: iso(12) });
    for (const format of ['csv', 'xlsx']) {
      const file = await t.req('GET', `/bankrolls/${source}/export?format=${format}`);
      const copy = (await t.post('/bankrolls', { name: 'Cópia ' + format })).id;
      const imported = await t.post(`/bankrolls/${copy}/import`, {
        format,
        contentBase64: file.raw.toString('base64'),
      });
      expect(imported.errors).toEqual([]);
      expect(imported.imported).toBe(3);
      const result = await t.get(`/bankrolls/${copy}/bets`);
      for (const placement of placements)
        expect(
          result.data.find((row: { event: string }) => row.event === placement.event),
        ).toMatchObject(placement);
      const stats = await t.get(`/bankrolls/${copy}/stats`);
      expect(stats.profit).toBe(56.4); // −45 no Lay; +65 no Back; +36,40 no Each-Way.
    }
  });
});

describe('backup e restauração', () => {
  it('backup JSON → apagar tudo → restaurar devolve os mesmos números', async () => {
    seedDemo(t.app.ctx);
    const before = await t.get('/bankrolls');
    const first = before.data[before.data.length - 2].id;
    const statsBefore = await t.get(`/bankrolls/${first}/stats`);
    const backup = await t.get('/backup');
    expect(backup.app).toBe('stakeforge');
    expect(backup.tables.bets.length).toBeGreaterThan(2000);

    expect((await t.req('POST', '/data/wipe', { confirm: 'sim' })).status).toBe(400);
    expect((await t.post('/data/wipe', { confirm: 'APAGAR TUDO' })).wiped).toBe(true);
    expect((await t.get('/bankrolls')).total).toBe(0);
    expect((await t.get('/sports')).total).toBeGreaterThanOrEqual(15);

    const restored = await t.post('/restore', backup);
    expect(restored.restored.bets).toBe(backup.tables.bets.length);
    const after = await t.get('/bankrolls');
    expect(after.total).toBe(before.total);
    expect(await t.get(`/bankrolls/${first}/stats`)).toEqual(statsBefore);
    expect((await t.get('/settings')).timeZone).toBe('UTC');
  });
  it('rejeita backup inválido', async () => {
    const other = { app: 'outro', version: 1, tables: {} };
    expect((await t.req('POST', '/restore', other)).status).toBe(400);
    const newer = { app: 'stakeforge', version: 99, tables: {} };
    expect((await t.req('POST', '/restore', newer)).status).toBe(422);
    const broken = { app: 'stakeforge', version: 1, tables: { bets: [{ id: 1 }] } };
    expect((await t.req('POST', '/restore', broken)).status).toBe(422);
  });
  it('cópia do arquivo .db: baixar, apagar e restaurar', async () => {
    seedDemo(t.app.ctx);
    const count = (await t.get('/meta')).bets;
    expect(count).toBeGreaterThan(2000);
    const file = await t.req('GET', '/backup/db');
    expect(file.status).toBe(200);
    expect(file.raw.subarray(0, 15).toString()).toBe('SQLite format 3');
    await t.post('/data/wipe', { confirm: 'APAGAR TUDO' });
    expect((await t.get('/meta')).bets).toBe(0);
    const res = await t.req('POST', '/restore/db', file.raw, octet);
    expect(res.status).toBe(200);
    expect((await t.get('/meta')).bets).toBe(count);
    expect((await t.req('POST', '/restore/db', Buffer.alloc(4096, 1), octet)).status).toBe(422);
    expect((await t.req('POST', '/restore/db', Buffer.from('x'), octet)).status).toBe(400);
  });
});

describe('contrato OpenAPI', () => {
  it('documento OpenAPI 3 válido, cobrindo todos os recursos', async () => {
    const doc = (await t.req('GET', '/api/openapi.json')).body;
    expect(doc.openapi).toMatch(/^3\./);
    expect(doc.info.title).toBe('StakeForge API');
    expect(doc.components.securitySchemes.apiKey).toMatchObject({
      type: 'apiKey',
      name: 'X-API-Key',
      in: 'header',
    });
    const paths = Object.keys(doc.paths);
    const expected = [
      '/bankrolls',
      '/bankrolls/{id}',
      '/bankrolls/{id}/bets',
      '/bets/{id}',
      '/bets/bulk',
      '/bankrolls/{id}/transactions',
      '/bankrolls/{id}/stats',
      '/bankrolls/{id}/equity-curve',
      '/bankrolls/{id}/calendar',
      '/bankrolls/{id}/import',
      '/bankrolls/{id}/export',
      '/analyzer',
      '/balancesheets',
      '/balancesheets/{id}/stats',
      '/bookmakers',
      '/tipsters',
      '/categories',
      '/competitions',
      '/sports',
      '/bet-types',
      '/methods',
      '/risings',
      '/optimizer/simulate',
      '/calculators/{name}',
      '/backup',
      '/restore',
      '/webhooks',
      '/api-keys',
      '/settings',
    ];
    for (const p of expected) expect(paths, p).toContain('/api/v1' + p);
    for (const [path, item] of Object.entries<any>(doc.paths)) {
      for (const [method, op] of Object.entries<any>(item)) {
        expect(op.responses, `${method} ${path}`).toBeTruthy();
        expect(op.summary, `${method} ${path}`).toBeTruthy();
        expect(op.tags?.length, `${method} ${path}`).toBeGreaterThan(0);
        for (const prm of op.parameters ?? []) {
          expect(prm.schema, `${method} ${path} ${prm.name}`).toBeTruthy();
        }
      }
    }
    const betPost = doc.paths['/api/v1/bankrolls/{id}/bets'].post;
    expect(betPost.requestBody.content['application/json'].schema.properties).toHaveProperty(
      'stake',
    );
    const listParams = doc.paths['/api/v1/bankrolls/{id}/bets'].get.parameters.map(
      (p: any) => p.name,
    );
    for (const n of ['page', 'limit', 'status', 'from', 'to', 'oddsMin'])
      expect(listParams).toContain(n);
  });
  it('Swagger UI disponível', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/api/docs/' });
    expect([200, 302]).toContain(res.statusCode);
  });
});
