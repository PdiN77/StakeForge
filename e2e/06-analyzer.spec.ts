import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { Api, expect, freezeTime, open, test, uid } from './fixtures';

/**
 * Bankroll de referência (BRL, banca 1000):
 *  A1 ganha   100 @ 2,00  esporte S1 · casa B1 · tipster T1 · categoria C1 · competição K1 · mercado M1 · seg 01/06 12:00 → +100
 *  A2 perdida  50 @ 3,00  esporte S1 · casa B2 · ter 02/06 12:00 → −50
 *  A3 ganha    20 @ 1,50  esporte S2 · casa B1 · dom 10/05 12:00 → +10
 *  A4 pendente 10 @ 5,00  esporte S2 · seg 11/05 12:00
 * Total: 4 apostas · lucro +60 · apostado (liquidado) 170 · ROI 35,29% · sucesso 66,67%.
 */
async function seed(page: Page, api: Api) {
  await freezeTime(page);
  const id = uid();
  const s1 = await api.lookup('sports', `Esporte A ${id}`);
  const s2 = await api.lookup('sports', `Esporte B ${id}`);
  const b1 = await api.lookup('bookmakers', `Casa A ${id}`);
  const b2 = await api.lookup('bookmakers', `Casa B ${id}`);
  const t1 = await api.lookup('tipsters', `Tipster A ${id}`);
  const c1 = await api.lookup('categories', `Categoria A ${id}`);
  const k1 = await api.lookup('competitions', `Liga A ${id}`, { sportId: s1.id });
  const m1 = await api.lookup('bet-types', `Mercado A ${id}`);
  const b = await api.bankroll({ name: `Analyzer ${id}` });
  await api.bets(b.id, [
    {
      event: 'A1',
      stake: 100,
      odds: 2,
      status: 'won',
      sportId: s1.id,
      bookmakerId: b1.id,
      tipsterId: t1.id,
      categoryId: c1.id,
      competitionId: k1.id,
      betTypeId: m1.id,
      placedAt: '2026-06-01T15:00:00.000Z',
    },
    {
      event: 'A2',
      stake: 50,
      odds: 3,
      status: 'lost',
      sportId: s1.id,
      bookmakerId: b2.id,
      placedAt: '2026-06-02T15:00:00.000Z',
    },
    {
      event: 'A3',
      stake: 20,
      odds: 1.5,
      status: 'won',
      sportId: s2.id,
      bookmakerId: b1.id,
      placedAt: '2026-05-10T15:00:00.000Z',
    },
    { event: 'A4', stake: 10, odds: 5, sportId: s2.id, placedAt: '2026-05-11T15:00:00.000Z' },
  ]);
  const cleanup = async () => {
    await api.delete(`/bankrolls/${b.id}`);
    await api.delete(`/competitions/${k1.id}`);
    for (const [kind, row] of [
      ['sports', s1],
      ['sports', s2],
      ['bookmakers', b1],
      ['bookmakers', b2],
      ['tipsters', t1],
      ['categories', c1],
      ['bet-types', m1],
    ] as const)
      await api.delete(`/${kind}/${row.id}`);
  };
  return { b, s1, s2, b1, b2, t1, c1, k1, m1, cleanup };
}

/** Linhas do corpo de uma tabela do Analyzer, como matriz de textos. */
async function table(page: Page, testId: string): Promise<string[][]> {
  return page
    .getByTestId(testId)
    .locator('tbody tr')
    .evaluateAll((trs) =>
      trs.map((tr) =>
        Array.from(tr.querySelectorAll('td')).map((td) => (td.textContent ?? '').trim()),
      ),
    );
}
const firstCol = async (page: Page, testId: string) => (await table(page, testId)).map((r) => r[0]);
const header = (page: Page, testId: string, name: string) =>
  page.getByTestId(testId).getByRole('columnheader', { name, exact: true });

test.describe('Analyzer', () => {
  test('sem fonte mostra o estado vazio; o seletor escolhe bankroll ou balanço', async ({
    page,
    api,
  }) => {
    const { b, cleanup } = await seed(page, api);
    const sheet = await api.post('/balancesheets', {
      name: `Balanço analyzer ${uid()}`,
      bankrollIds: [b.id],
    });
    await open(page, '/analyzer', '[data-testid="analyzer-select"]');
    await expect(page.getByText('Nada selecionado')).toBeVisible();
    await expect(page.getByTestId('analyzer-source')).toHaveText(
      'Escolha um bankroll ou balanço para analisar.',
    );
    await expect(page.getByTestId('tab-all')).toHaveCount(0);

    await page.getByTestId('analyzer-select').selectOption(`bankroll:${b.id}`);
    await expect(page).toHaveURL(new RegExp(`/analyzer/${b.id}`));
    await expect(page.getByTestId('analyzer-source')).toHaveText(`${b.name} · BRL`);
    await expect(page.getByTestId('an-bets')).toContainText('4');
    await expect(page.getByTestId('analyzer-select')).toHaveValue(`bankroll:${b.id}`);

    // trocar para um balanço (mesmos números: ele só contém este bankroll)
    await page.getByTestId('analyzer-select').selectOption(`sheet:${sheet.id}`);
    await expect(page).toHaveURL(new RegExp(`/analyzer\\?sheet=${sheet.id}`));
    await expect(page.getByTestId('analyzer-source')).toHaveText(`${sheet.name} · BRL`);
    await expect(page.getByTestId('an-bets')).toContainText('4');
    await expect(page.getByTestId('an-profit')).toContainText('+R$ 60,00');

    // e para outro bankroll (demonstração)
    const demo = await api.firstBankroll('NBA & Tênis');
    await page.getByTestId('analyzer-select').selectOption(`bankroll:${demo.id}`);
    await expect(page.getByTestId('analyzer-source')).toHaveText('NBA & Tênis · EUR');
    await expect(page.getByTestId('an-bets')).toContainText('600');
    await api.delete(`/balancesheets/${sheet.id}`);
    await cleanup();
  });

  test('aba Todos: KPIs e as 6 tabelas com valores conferidos à mão', async ({ page, api }) => {
    const { b, b1, b2, cleanup } = await seed(page, api);
    await open(page, `/analyzer/${b.id}`, '[data-testid="table-status"]');
    await expect(page.getByTestId('tab-all')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('an-profit')).toContainText('+R$ 60,00');
    await expect(page.getByTestId('an-bets')).toContainText('4');
    await expect(page.getByTestId('an-roi')).toContainText('35,29%'); // 60 / 170
    await expect(page.getByTestId('an-hit')).toContainText('66,67%'); // 2 de 3
    const all = page.getByTestId('analyzer-all');
    await expect(
      all.locator('.rounded-card').filter({ hasText: 'Valor total apostado' }).first(),
    ).toContainText('R$ 170,00');
    await expect(
      all.locator('.rounded-card').filter({ hasText: 'Fator de lucro' }).first(),
    ).toContainText('2,20'); // 110 / 50
    await expect(
      all.locator('.rounded-card').filter({ hasText: 'Lucro total (bruto)' }).first(),
    ).toContainText('R$ 110,00');
    await expect(
      all.locator('.rounded-card').filter({ hasText: 'Perda total (bruta)' }).first(),
    ).toContainText('R$ 50,00');
    await expect(
      all.locator('.rounded-card').filter({ hasText: 'Maior aposta' }).first(),
    ).toContainText('R$ 100,00');

    for (const id of [
      'table-status',
      'table-format',
      'table-stake',
      'table-odds',
      'table-bookmaker',
      'table-ev',
    ]) {
      await expect(page.getByTestId(id)).toBeVisible();
      await expect(page.getByTestId(id).locator('thead th')).toHaveCount(8);
      expect((await table(page, id)).length, id).toBeGreaterThan(0);
    }
    for (const caption of [
      'Por status',
      'Por formato',
      'Por faixa de valor',
      'Por faixa de odd',
      'Por casa de aposta',
      'Por valor esperado (EV)',
    ]) {
      await expect(page.getByRole('heading', { name: caption, exact: true })).toBeVisible();
    }

    // por status: colunas = rótulo, apostas, %, apostado, lucro, ROI, sucesso, odd média
    const status = Object.fromEntries((await table(page, 'table-status')).map((r) => [r[0], r]));
    expect(status['Ganha']).toEqual([
      'Ganha',
      '2',
      '50,0%',
      'R$ 120,00',
      '+R$ 110,00',
      '91,67%',
      '100,00%',
      '1,75',
    ]);
    expect(status['Perdida']!.slice(0, 5)).toEqual([
      'Perdida',
      '1',
      '25,0%',
      'R$ 50,00',
      '−R$ 50,00',
    ]);
    expect(status['Pendente']!.slice(0, 3)).toEqual(['Pendente', '1', '25,0%']);
    // por formato: tudo simples
    const format = await table(page, 'table-format');
    expect(format.find((r) => r[0] === 'Simples')!.slice(0, 5)).toEqual([
      'Simples',
      '4',
      '100,0%',
      'R$ 170,00',
      '+R$ 60,00',
    ]);
    // por casa
    const houses = Object.fromEntries((await table(page, 'table-bookmaker')).map((r) => [r[0], r]));
    expect(houses[b1.name]!.slice(0, 6)).toEqual([
      b1.name,
      '2',
      '50,0%',
      'R$ 120,00',
      '+R$ 110,00',
      '91,67%',
    ]);
    expect(houses[b2.name]!.slice(0, 6)).toEqual([
      b2.name,
      '1',
      '25,0%',
      'R$ 50,00',
      '−R$ 50,00',
      '-100,00%',
    ]);
    expect(houses['Sem casa']!.slice(0, 2)).toEqual(['Sem casa', '1']);
    await cleanup();
  });

  test('cada aba renderiza as suas tabelas', async ({ page, api }) => {
    const { b, s1, s2, b1, b2, t1, c1, k1, m1, cleanup } = await seed(page, api);
    await open(page, `/analyzer/${b.id}`, '[data-testid="table-status"]');
    const tabs = [
      'all',
      'period',
      'sport',
      'competition',
      'tipster',
      'bookmaker',
      'category',
      'betType',
      'market',
      'bets',
    ];
    await expect(page.locator('[data-testid^="tab-"]')).toHaveCount(tabs.length);

    // Período: dia da semana, mês, hora e ano
    await page.getByTestId('tab-period').click();
    await expect(page).toHaveURL(/tab=period/);
    await expect(page.getByTestId('analyzer-period')).toBeVisible();
    for (const id of ['table-weekday', 'table-month', 'table-hour', 'table-year'])
      await expect(page.getByTestId(id)).toBeVisible();
    await expect(
      page.getByTestId('profit-bars').locator('.recharts-bar-rectangle'),
    ).not.toHaveCount(0);
    const weekday = Object.fromEntries((await table(page, 'table-weekday')).map((r) => [r[0], r]));
    expect(weekday['Segunda-feira']!.slice(0, 5)).toEqual([
      'Segunda-feira',
      '2',
      '50,0%',
      'R$ 100,00',
      '+R$ 100,00',
    ]); // A1 + A4 pendente
    expect(weekday['Terça-feira']!.slice(0, 5)).toEqual([
      'Terça-feira',
      '1',
      '25,0%',
      'R$ 50,00',
      '−R$ 50,00',
    ]);
    expect(weekday['Domingo']!.slice(0, 5)).toEqual([
      'Domingo',
      '1',
      '25,0%',
      'R$ 20,00',
      '+R$ 10,00',
    ]);
    const month = Object.fromEntries((await table(page, 'table-month')).map((r) => [r[0], r]));
    expect(month['Junho 2026']!.slice(0, 5)).toEqual([
      'Junho 2026',
      '2',
      '50,0%',
      'R$ 150,00',
      '+R$ 50,00',
    ]);
    expect(month['Maio 2026']!.slice(0, 5)).toEqual([
      'Maio 2026',
      '2',
      '50,0%',
      'R$ 20,00',
      '+R$ 10,00',
    ]);
    expect(await table(page, 'table-hour')).toHaveLength(1); // tudo às 12h (horário de São Paulo)
    expect((await table(page, 'table-hour'))[0]!.slice(0, 2)).toEqual(['12h', '4']);
    expect((await table(page, 'table-year'))[0]!.slice(0, 5)).toEqual([
      '2026',
      '4',
      '100,0%',
      'R$ 170,00',
      '+R$ 60,00',
    ]);

    // dimensões de cadastro: uma tabela + gráfico de barras
    const dims: [string, string, string[]][] = [
      ['sport', 'Por esporte', [s1.name, s2.name]],
      ['competition', 'Por competição', [k1.name, 'Sem competição']],
      ['tipster', 'Por tipster', [t1.name, 'Sem tipster']],
      ['bookmaker', 'Por casa de aposta', [b1.name, b2.name, 'Sem casa']],
      ['category', 'Por categoria', [c1.name, 'Sem categoria']],
      ['betType', 'Por tipo de aposta', ['Simples']],
      ['market', 'Por mercado', [m1.name, 'Sem mercado']],
    ];
    for (const [tab, caption, labels] of dims) {
      await page.getByTestId(`tab-${tab}`).click();
      await expect(page.getByTestId(`tab-${tab}`)).toHaveAttribute('aria-selected', 'true');
      await expect(page).toHaveURL(new RegExp(`tab=${tab}`));
      await expect(
        page.getByTestId('table-dimension').getByRole('heading', { name: caption, exact: true }),
      ).toBeVisible();
      expect((await firstCol(page, 'table-dimension')).sort(), tab).toEqual([...labels].sort());
      await expect(page.getByTestId('profit-bars')).toBeVisible();
      // a soma das apostas das linhas é sempre o total
      const sum = (await table(page, 'table-dimension')).reduce((a, r) => a + Number(r[1]), 0);
      expect(sum, tab).toBe(4);
    }
    // valores de uma dimensão conferidos à mão (esporte)
    await page.getByTestId('tab-sport').click();
    await expect(
      page
        .getByTestId('table-dimension')
        .getByRole('heading', { name: 'Por esporte', exact: true }),
    ).toBeVisible();
    const sport = Object.fromEntries((await table(page, 'table-dimension')).map((r) => [r[0], r]));
    expect(sport[s1.name]).toEqual([
      s1.name,
      '2',
      '50,0%',
      'R$ 150,00',
      '+R$ 50,00',
      '33,33%',
      '50,00%',
      '2,50',
    ]);
    expect(sport[s2.name]!.slice(0, 7)).toEqual([
      s2.name,
      '2',
      '50,0%',
      'R$ 20,00',
      '+R$ 10,00',
      '50,00%',
      '100,00%',
    ]);

    // a aba fica na URL
    await page.reload();
    await expect(page.getByTestId('tab-sport')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('table-dimension')).toBeVisible();
    await page.getByTestId('tab-all').click();
    await expect(page).not.toHaveURL(/tab=/);
    await expect(page.getByTestId('table-status')).toBeVisible();
    await cleanup();
  });

  test('tabela ordenável: clicar no cabeçalho ordena e inverte', async ({ page, api }) => {
    const { b, b1, b2, cleanup } = await seed(page, api);
    await open(page, `/analyzer/${b.id}?tab=bookmaker`, '[data-testid="table-dimension"]');
    // começa por lucro, do maior para o menor: B1 (+110), Sem casa (0), B2 (−50)
    await expect(header(page, 'table-dimension', 'Lucro')).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    expect(await firstCol(page, 'table-dimension')).toEqual([b1.name, 'Sem casa', b2.name]);

    await header(page, 'table-dimension', 'Lucro').getByRole('button').click();
    await expect(header(page, 'table-dimension', 'Lucro')).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
    expect(await firstCol(page, 'table-dimension')).toEqual([b2.name, 'Sem casa', b1.name]);

    // coluna de texto: A→Z, depois Z→A
    await header(page, 'table-dimension', 'Casa de aposta').getByRole('button').click();
    await expect(header(page, 'table-dimension', 'Casa de aposta')).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
    await expect(header(page, 'table-dimension', 'Lucro')).toHaveAttribute('aria-sort', 'none');
    expect(await firstCol(page, 'table-dimension')).toEqual([b1.name, b2.name, 'Sem casa']);
    await header(page, 'table-dimension', 'Casa de aposta').getByRole('button').click();
    await expect(header(page, 'table-dimension', 'Casa de aposta')).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    expect(await firstCol(page, 'table-dimension')).toEqual(['Sem casa', b2.name, b1.name]);

    // coluna numérica começa do maior: apostado 120, 50, 0
    await header(page, 'table-dimension', 'Valor apostado').getByRole('button').click();
    await expect(header(page, 'table-dimension', 'Valor apostado')).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    expect(await firstCol(page, 'table-dimension')).toEqual([b1.name, b2.name, 'Sem casa']);
    await cleanup();
  });

  test('exportar CSV de uma tabela baixa o arquivo com as linhas na ordem da tela', async ({
    page,
    api,
  }) => {
    const { b, s1, s2, cleanup } = await seed(page, api);
    await open(page, `/analyzer/${b.id}?tab=sport`, '[data-testid="table-dimension"]');
    const wait = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exportar CSV: Por esporte' }).click();
    const dl = await wait;
    expect(dl.suggestedFilename()).toBe('por-sport.csv');
    const lines = readFileSync(await dl.path(), 'utf8')
      .replace(/^\uFEFF/, '')
      .split('\r\n');
    expect(lines[0]).toBe('Esporte,Apostas,%,Valor apostado,Lucro,ROI,Sucesso,Odd média');
    expect(lines).toHaveLength(3);
    expect(lines[1]!.split(',').slice(0, 5)).toEqual([s1.name, '2', '0.5', '150', '50']); // valores crus, não formatados
    expect(lines[2]!.split(',').slice(0, 5)).toEqual([s2.name, '2', '0.5', '20', '10']);

    // na aba Todos, cada tabela tem o seu botão
    await page.getByTestId('tab-all').click();
    const wait2 = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exportar CSV: Por status' }).click();
    expect((await wait2).suggestedFilename()).toBe('por-status.csv');
    await cleanup();
  });

  test('filtro de período: datas, atalhos e período sem apostas', async ({ page, api }) => {
    const { b, cleanup } = await seed(page, api);
    await open(page, `/analyzer/${b.id}`, '[data-testid="table-status"]');
    await expect(page.getByTestId('an-bets')).toContainText('4');

    // De 01/06 → só A1 e A2
    await page.getByTestId('analyzer-from').fill('2026-06-01');
    await expect(page).toHaveURL(/from=2026-06-01/);
    await expect(page.getByTestId('an-bets')).toContainText('2');
    await expect(page.getByTestId('an-profit')).toContainText('+R$ 50,00');
    await expect(page.getByTestId('analyzer-quick').locator('option:checked')).toHaveText(
      'Personalizado',
    );
    // Até 01/06 → só A1
    await page.getByTestId('analyzer-to').fill('2026-06-01');
    await expect(page.getByTestId('an-bets')).toContainText('1');
    await expect(page.getByTestId('an-profit')).toContainText('+R$ 100,00');
    // o período vale para as outras abas
    await page.getByTestId('tab-bets').click();
    await expect(page.getByTestId('analyzer-bets-total')).toHaveText('1 aposta');
    await page.getByTestId('tab-all').click();

    // atalho "Últimos 30 dias" (relógio fixo em 15/06 → desde 16/05)
    await page.getByTestId('analyzer-quick').selectOption({ label: 'Últimos 30 dias' });
    await expect(page.getByTestId('analyzer-from')).toHaveValue('2026-05-16');
    await expect(page.getByTestId('analyzer-to')).toHaveValue('');
    await expect(page.getByTestId('an-bets')).toContainText('2');
    // "Últimos 90 dias" pega as 4
    await page.getByTestId('analyzer-quick').selectOption({ label: 'Últimos 90 dias' });
    await expect(page.getByTestId('analyzer-from')).toHaveValue('2026-03-17');
    await expect(page.getByTestId('an-bets')).toContainText('4');
    // "Todo o período" limpa
    await page.getByTestId('analyzer-quick').selectOption({ label: 'Todo o período' });
    await expect(page.getByTestId('analyzer-from')).toHaveValue('');
    await expect(page).not.toHaveURL(/from=/);
    await expect(page.getByTestId('an-bets')).toContainText('4');

    // período sem apostas
    await page.getByTestId('analyzer-from').fill('2027-01-01');
    await expect(page.getByText('Sem apostas neste período')).toBeVisible();
    await expect(page.getByTestId('table-status')).toHaveCount(0);
    await cleanup();
  });

  test('aba Apostas: lista, ordenação no servidor e exportação CSV', async ({ page, api }) => {
    const { b, b1, s1, s2, cleanup } = await seed(page, api);
    await open(page, `/analyzer/${b.id}?tab=bets`, '[data-testid="analyzer-bets"]');
    const bets = page.getByTestId('analyzer-bets');
    await expect(page.getByTestId('analyzer-bets-total')).toHaveText('4 apostas');
    await expect(bets.locator('thead th')).toHaveText([
      'Data',
      'Evento',
      'Esporte',
      'Casa de aposta',
      'Odd',
      'Valor',
      'Lucro',
      'Status',
    ]);
    await expect(bets.locator('tbody tr')).toHaveCount(4);
    // padrão: mais recentes primeiro
    expect((await table(page, 'analyzer-bets')).map((r) => r[1])).toEqual(['A2', 'A1', 'A4', 'A3']);
    const a1 = (await table(page, 'analyzer-bets')).find((r) => r[1] === 'A1')!;
    expect(a1).toEqual([
      '01/06/2026 12:00',
      'A1',
      s1.name,
      b1.name,
      '2,00',
      'R$ 100,00',
      '+R$ 100,00',
      'Ganha',
    ]);
    const a4 = (await table(page, 'analyzer-bets')).find((r) => r[1] === 'A4')!;
    expect(a4.slice(4)).toEqual(['5,00', 'R$ 10,00', '—', 'Pendente']);

    // ordenar por Valor (maior primeiro), depois inverter
    await bets.getByRole('columnheader', { name: 'Valor' }).getByRole('button').click();
    await expect(bets.getByRole('columnheader', { name: 'Valor' })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    await expect(bets.locator('tbody tr td:nth-child(2)')).toHaveText(['A1', 'A2', 'A3', 'A4']);
    await bets.getByRole('columnheader', { name: 'Valor' }).getByRole('button').click();
    await expect(bets.getByRole('columnheader', { name: 'Valor' })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
    await expect(bets.locator('tbody tr td:nth-child(2)')).toHaveText(['A4', 'A3', 'A2', 'A1']);
    // por Odd
    await bets.getByRole('columnheader', { name: 'Odd' }).getByRole('button').click();
    await expect(bets.locator('tbody tr td:nth-child(2)')).toHaveText(['A4', 'A2', 'A1', 'A3']);
    // colunas de cadastro não são ordenáveis
    await expect(
      bets.getByRole('columnheader', { name: 'Esporte' }).getByRole('button'),
    ).toHaveCount(0);

    const wait = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exportar CSV: Apostas' }).click();
    const dl = await wait;
    expect(dl.suggestedFilename()).toBe('analyzer-apostas.csv');
    const lines = readFileSync(await dl.path(), 'utf8')
      .replace(/^\uFEFF/, '')
      .split('\r\n');
    expect(lines[0]).toBe('Data,Evento,Esporte,Casa de aposta,Odd,Valor,Lucro,Status');
    expect(lines).toHaveLength(5);
    expect(lines[1]).toBe(`2026-05-11T15:00:00.000Z,A4,${s2.name},,5,10,,Pendente`);
    await cleanup();
  });

  test('aba Apostas pagina de 100 em 100 no bankroll de demonstração', async ({ page, api }) => {
    const demo = await api.firstBankroll('NBA & Tênis');
    await open(page, `/analyzer/${demo.id}?tab=bets`, '[data-testid="analyzer-bets"]');
    const bets = page.getByTestId('analyzer-bets');
    await expect(page.getByTestId('analyzer-bets-total')).toHaveText('600 apostas');
    await expect(bets.locator('tbody tr')).toHaveCount(100);
    await expect(bets.getByText('1/6', { exact: true })).toBeVisible();
    await expect(bets.getByRole('button', { name: 'Página anterior' })).toBeDisabled();
    const first = await bets.locator('tbody tr').first().innerText();
    await bets.getByRole('button', { name: 'Próxima página' }).click();
    await expect(bets.getByText('2/6', { exact: true })).toBeVisible();
    await expect(bets.locator('tbody tr')).toHaveCount(100);
    await expect(bets.locator('tbody tr').first()).not.toHaveText(first);
    await bets.getByRole('button', { name: 'Página anterior' }).click();
    await expect(bets.getByText('1/6', { exact: true })).toBeVisible();
  });
});
