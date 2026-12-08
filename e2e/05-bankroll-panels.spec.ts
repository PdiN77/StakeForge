import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import {
  Api,
  dialog,
  expect,
  freezeTime,
  menuItem,
  open,
  rowByTitle,
  rows,
  test,
  toast,
  uid,
} from './fixtures';

/** Valor de uma linha do drawer de estatísticas, pelo rótulo. */
const stat = (page: Page, label: string) =>
  page
    .getByTestId('stats-list')
    .locator(`xpath=.//dt[normalize-space()="${label}"]/following-sibling::dd`);
const titles = (page: Page) => page.getByTestId('bet-title');

/**
 * Bankroll de referência (banca 1000):
 *  F1 ganha   100 @ 2,00  casa X  01/06  → +100
 *  F2 perdida  50 @ 3,00  casa X  02/06  →  −50
 *  F3 ganha    20 @ 1,50  casa Y  10/05  →  +10
 *  F4 pendente 10 @ 5,00  casa Y  11/05
 *  F5 múltipla ganha 10 @ 2×2 = 4,00  12/05 → +30
 * Total: 5 apostas, lucro +90.
 */
async function seed(page: Page, api: Api, name: string) {
  await freezeTime(page);
  const x = await api.lookup('bookmakers', `Casa X ${uid()}`);
  const y = await api.lookup('bookmakers', `Casa Y ${uid()}`);
  const b = await api.bankroll({ name: `${name} ${uid()}` });
  await api.bets(b.id, [
    {
      event: 'F1',
      stake: 100,
      odds: 2,
      status: 'won',
      bookmakerId: x.id,
      placedAt: '2026-06-01T15:00:00.000Z',
    },
    {
      event: 'F2',
      stake: 50,
      odds: 3,
      status: 'lost',
      bookmakerId: x.id,
      placedAt: '2026-06-02T15:00:00.000Z',
      comment: 'linha ruim',
    },
    {
      event: 'F3',
      stake: 20,
      odds: 1.5,
      status: 'won',
      bookmakerId: y.id,
      placedAt: '2026-05-10T15:00:00.000Z',
    },
    { event: 'F4', stake: 10, odds: 5, bookmakerId: y.id, placedAt: '2026-05-11T15:00:00.000Z' },
    {
      event: 'F5',
      type: 'multiple',
      odds: undefined,
      stake: 10,
      placedAt: '2026-05-12T15:00:00.000Z',
      selections: [
        { event: 'Perna 1', odds: 2, status: 'won' },
        { event: 'Perna 2', odds: 2, status: 'won' },
      ],
    },
  ]);
  const cleanup = async () => {
    await api.delete(`/bankrolls/${b.id}`);
    await api.delete(`/bookmakers/${x.id}`);
    await api.delete(`/bookmakers/${y.id}`);
  };
  return { b, x, y, cleanup };
}

async function bankrollMenu(page: Page, item: string | RegExp) {
  await page.getByTestId('menu-bankroll').click();
  await menuItem(page, item).click();
}
async function toolsMenu(page: Page, item: string) {
  await page.getByTestId('menu-tools').click();
  await menuItem(page, item).click();
}

async function downloadBankrollCsv(page: Page) {
  await toolsMenu(page, 'Exportar bankroll');
  await expect(dialog(page).getByRole('heading', { name: 'Exportar bankroll' })).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog(page).getByRole('button', { name: 'Baixar o arquivo' }).click(),
  ]);
  return download;
}

test.describe('Detalhe do bankroll: painéis', () => {
  test('Filtros mudam a lista e os KPIs, mostram o indicador de filtro ativo e "Limpar tudo" desfaz', async ({
    page,
    api,
  }) => {
    const { b, x, cleanup } = await seed(page, api, 'Filtros');
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    await expect(rows(page)).toHaveCount(5);
    await expect(page.getByTestId('kpi-profit')).toContainText('+R$ 90,00');
    await expect(page.getByTestId('active-filters')).toHaveCount(0);
    await expect(page.getByTestId('filter-count')).toHaveCount(0);

    // status = Ganha → F1, F5, F3 (+100 +30 +10)
    await page.getByTestId('open-filters').click();
    await expect(dialog(page).getByRole('heading', { name: 'Filtros' })).toBeVisible();
    await page.getByTestId('filter-status').selectOption('won');
    await page.getByTestId('filters-apply').click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\?status=won$/);
    await expect(titles(page)).toHaveText(['F1', 'F5', 'F3']);
    await expect(page.getByTestId('kpi-bets')).toContainText('3');
    await expect(page.getByTestId('kpi-profit')).toContainText('+R$ 140,00');
    await expect(page.getByTestId('kpi-roi')).toContainText('Sucesso: 100,00%');
    // os totais dos meses também são os filtrados
    await expect(page.getByTestId('month-total')).toHaveText(['+R$ 100,00', '+R$ 40,00']);
    // indicador de filtro ativo
    await expect(page.getByTestId('filter-count')).toHaveText('1');
    await expect(page.getByTestId('active-filters')).toContainText('Filtros ativos');
    await expect(page.getByRole('button', { name: 'Remover filtro: Ganha' })).toBeVisible();

    // + casa X → só F1; o drawer reabre com o que já está aplicado
    await page.getByTestId('open-filters').click();
    await expect(page.getByTestId('filter-status')).toHaveValue('won');
    await page.getByTestId('filter-bookmakerId').selectOption(String(x.id));
    await page.getByTestId('filters-apply').click();
    await expect(titles(page)).toHaveText(['F1']);
    await expect(page.getByTestId('filter-count')).toHaveText('2');
    await expect(page.getByTestId('kpi-profit')).toContainText('+R$ 100,00');
    await expect(page.getByRole('button', { name: `Remover filtro: ${x.name}` })).toBeVisible();

    // os filtros ficam na URL e sobrevivem ao recarregar
    await page.reload();
    await expect(titles(page)).toHaveText(['F1']);
    await expect(page.getByTestId('filter-count')).toHaveText('2');

    // remover um chip → só casa X: F2 e F1 (−50 +100)
    await page.getByRole('button', { name: 'Remover filtro: Ganha' }).click();
    await expect(titles(page)).toHaveText(['F2', 'F1']);
    await expect(page.getByTestId('kpi-profit')).toContainText('+R$ 50,00');
    await expect(page.getByTestId('filter-count')).toHaveText('1');

    // "Limpar tudo" volta ao bankroll inteiro
    await page.getByTestId('clear-filters').click();
    await expect(rows(page)).toHaveCount(5);
    await expect(page.getByTestId('kpi-profit')).toContainText('+R$ 90,00');
    await expect(page.getByTestId('active-filters')).toHaveCount(0);
    await expect(page.getByTestId('filter-count')).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/bankroll/${b.id}$`));
    await cleanup();
  });

  test('Filtros por pesquisa, formato, odd mínima e data; sem resultado mostra o estado vazio', async ({
    page,
    api,
  }) => {
    const { b, cleanup } = await seed(page, api, 'Filtros 2');
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    const apply = async (fill: () => Promise<unknown>) => {
      await page.getByTestId('open-filters').click();
      await page.getByTestId('filters-clear').click();
      await fill();
      await page.getByTestId('filters-apply').click();
      await expect(dialog(page)).toHaveCount(0);
    };

    await apply(() => page.getByTestId('filter-search').fill('F3'));
    await expect(titles(page)).toHaveText(['F3']);
    await expect(page.getByTestId('active-filters')).toContainText('Pesquisa: F3');

    await apply(() => page.getByTestId('filter-search').fill('linha ruim')); // busca também no comentário
    await expect(titles(page)).toHaveText(['F2']);

    await apply(() => page.getByTestId('filter-type').selectOption('multiple'));
    await expect(titles(page)).toHaveText(['F5']);
    await expect(page.getByTestId('active-filters')).toContainText('Múltipla');

    await apply(() => page.getByTestId('filter-oddsMin').fill('3'));
    await expect(titles(page)).toHaveText(['F2', 'F5', 'F4']); // 3,00 · 4,00 · 5,00
    await expect(page.getByTestId('active-filters')).toContainText('Odd mín.: 3');

    await apply(async () => {
      await page.getByTestId('filter-oddsMin').fill('3');
      await page.getByTestId('filter-oddsMax').fill('4,5');
    });
    await expect(titles(page)).toHaveText(['F2', 'F5']);
    await expect(page.getByTestId('filter-count')).toHaveText('2');

    await apply(() => page.getByTestId('filter-from').fill('2026-06-01'));
    await expect(titles(page)).toHaveText(['F2', 'F1']);
    await expect(page.getByTestId('active-filters')).toContainText('De: 01/06/2026');

    await apply(() => page.getByTestId('filter-to').fill('2026-05-11'));
    await expect(titles(page)).toHaveText(['F4', 'F3']);

    await apply(() => page.getByTestId('filter-stakeMin').fill('50'));
    await expect(titles(page)).toHaveText(['F2', 'F1']);

    // sem resultado
    await apply(() => page.getByTestId('filter-search').fill('nada-com-esse-texto'));
    await expect(page.getByText('Nenhuma aposta com esses filtros')).toBeVisible();
    await expect(page.getByTestId('kpi-bets')).toContainText('0');
    await page.getByRole('main').getByRole('button', { name: 'Limpar tudo' }).last().click();
    await expect(rows(page)).toHaveCount(5);

    // "Limpar tudo" dentro do drawer esvazia o rascunho
    await page.getByTestId('open-filters').click();
    await page.getByTestId('filter-search').fill('F1');
    await page.getByTestId('filter-status').selectOption('won');
    await page.getByTestId('filters-clear').click();
    await expect(page.getByTestId('filter-search')).toHaveValue('');
    await expect(page.getByTestId('filter-status')).toHaveValue('');
    await page.getByTestId('filters-apply').click();
    await expect(rows(page)).toHaveCount(5);
    await cleanup();
  });

  test('Estatísticas: valores conferidos à mão e "Mostrar o total" com filtro ativo', async ({
    page,
    api,
  }) => {
    const { b, cleanup } = await seed(page, api, 'Estatísticas');
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    await page.getByTestId('open-stats').click();
    await expect(dialog(page).getByRole('heading', { name: 'Estatísticas' })).toBeVisible();
    await expect(dialog(page)).toContainText('Calculadas sobre todas as apostas.');
    await expect(dialog(page).getByLabel('Mostrar o total')).toHaveCount(0); // sem filtro não há o que alternar
    await expect(stat(page, 'Apostas')).toHaveText('4'); // só liquidadas
    await expect(stat(page, 'Ganhas')).toHaveText('3');
    await expect(stat(page, 'Perdidas')).toHaveText('1');
    await expect(stat(page, 'Pendentes')).toHaveText('1');
    await expect(stat(page, 'Sucesso')).toHaveText('75,00%'); // 3 de 4 liquidadas
    await expect(stat(page, 'Valor total apostado')).toHaveText('R$ 180,00'); // 100 + 50 + 20 + 10
    await expect(stat(page, 'Valor médio da aposta')).toHaveText('R$ 45,00');
    await expect(stat(page, 'Lucro total')).toHaveText('+R$ 90,00');
    await expect(stat(page, 'ROI')).toHaveText('50,00%'); // 90 / 180
    await expect(stat(page, 'Progressão')).toHaveText('9,00%'); // 90 / 1000
    await expect(stat(page, 'Capital atual')).toHaveText('R$ 1.080,00'); // 1000 + 90 − 10 em curso
    await expect(stat(page, 'Valor em curso')).toHaveText('R$ 10,00');
    await expect(stat(page, 'Lucro mais alto (1 aposta)')).toHaveText('R$ 100,00');
    await expect(stat(page, 'Maior perda (1 aposta)')).toHaveText('R$ 50,00'); // mostrada em valor absoluto
    await expect(stat(page, 'Maior aposta')).toHaveText('R$ 100,00');
    await expect(stat(page, 'Lucro médio por aposta')).toHaveText('+R$ 22,50'); // 90 / 4
    await expect(stat(page, 'Fator de lucro')).toHaveText('2,80'); // 140 / 50
    await expect(stat(page, 'Maior sequência de vitórias')).toHaveText('3'); // em ordem de data: F3, F5 e F1 ganhas (F4 pendente não conta), depois F2 perdida
    await expect(stat(page, 'Maior sequência de derrotas')).toHaveText('1');
    await expect(stat(page, 'Depósitos')).toHaveText('R$ 0,00');
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);

    // com filtro (só perdidas): estatísticas filtradas, e o total sob demanda
    await open(page, `/bankroll/${b.id}?status=lost`, '[data-testid="bet-row"]');
    await page.getByTestId('open-stats').click();
    await expect(dialog(page)).toContainText('Calculadas sobre as apostas filtradas.');
    await expect(stat(page, 'Apostas')).toHaveText('1');
    await expect(stat(page, 'Lucro total')).toHaveText('−R$ 50,00');
    await expect(stat(page, 'Sucesso')).toHaveText('0,00%');
    const total = dialog(page).getByLabel('Mostrar o total');
    await expect(total).not.toBeChecked();
    await total.check();
    await expect(dialog(page)).toContainText('Calculadas sobre todas as apostas.');
    await expect(stat(page, 'Apostas')).toHaveText('5');
    await expect(stat(page, 'Lucro total')).toHaveText('+R$ 90,00');
    await expect(stat(page, 'ROI')).toHaveText('50,00%');
    await total.uncheck();
    await expect(stat(page, 'Apostas')).toHaveText('1');
    // a lista atrás do drawer continua filtrada
    await page.keyboard.press('Escape');
    await expect(titles(page)).toHaveText(['F2']);
    await cleanup();
  });

  test('Calendário: navega pelos meses e clicar em um dia filtra a lista', async ({
    page,
    api,
  }) => {
    const { b, cleanup } = await seed(page, api, 'Calendário');
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    await page.getByTestId('open-calendar').click();
    await expect(dialog(page).getByRole('heading', { name: 'Calendário' })).toBeVisible();

    // abre no mês atual (relógio fixo em 15/06/2026)
    await expect(page.getByTestId('cal-month')).toHaveText('Junho 2026');
    await expect(page.getByTestId('cal-profit')).toHaveText('+R$ 50,00'); // F1 +100, F2 −50
    await expect(page.getByTestId('cal-bets')).toHaveText('2');
    await expect(page.getByTestId('cal-grid').locator('button')).toHaveCount(30);
    await expect(page.getByTestId('cal-day-2026-06-01')).toBeEnabled();
    await expect(page.getByTestId('cal-day-2026-06-01')).toContainText('100');
    await expect(page.getByTestId('cal-day-2026-06-02')).toContainText('-50');
    await expect(page.getByTestId('cal-day-2026-06-03')).toBeDisabled();
    await expect(page.getByTestId('cal-day-2026-06-01')).toHaveAccessibleName(
      '01/06/2026: 1 aposta, +R$ 100,00',
    );

    await page.getByTestId('cal-prev').click();
    await expect(page.getByTestId('cal-month')).toHaveText('Maio 2026');
    await expect(page.getByTestId('cal-profit')).toHaveText('+R$ 40,00'); // F3 +10, F5 +30, F4 pendente
    await expect(page.getByTestId('cal-bets')).toHaveText('3');
    await expect(page.getByTestId('cal-grid').locator('button')).toHaveCount(31);
    await expect(page.getByTestId('cal-day-2026-05-10')).toBeEnabled();
    await expect(page.getByTestId('cal-day-2026-05-09')).toBeDisabled();

    await page.getByTestId('cal-prev').click();
    await expect(page.getByTestId('cal-month')).toHaveText('Abril 2026');
    await expect(page.getByTestId('cal-bets')).toHaveText('0');
    await expect(page.getByTestId('cal-profit')).toHaveText('R$ 0,00');
    await expect(page.getByTestId('cal-grid').locator('button:enabled')).toHaveCount(0);

    await page.getByTestId('cal-next').click();
    await page.getByTestId('cal-next').click();
    await page.getByTestId('cal-next').click();
    await expect(page.getByTestId('cal-month')).toHaveText('Julho 2026');
    await expect(page.getByTestId('cal-bets')).toHaveText('0');
    // virada de ano
    for (let i = 0; i < 7; i++) await page.getByTestId('cal-prev').click();
    await expect(page.getByTestId('cal-month')).toHaveText('Dezembro 2025');
    for (let i = 0; i < 5; i++) await page.getByTestId('cal-next').click();
    await expect(page.getByTestId('cal-month')).toHaveText('Maio 2026');

    // clicar no dia fecha o drawer e filtra
    await page.getByTestId('cal-day-2026-05-10').click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\?day=2026-05-10$/);
    await expect(titles(page)).toHaveText(['F3']);
    await expect(page.getByTestId('active-filters')).toContainText('Dia: 10/05/2026');
    await expect(page.getByTestId('kpi-bets')).toContainText('1');
    await expect(page.getByTestId('kpi-profit')).toContainText('+R$ 10,00');

    // outro dia substitui o anterior; o calendário não fica preso ao dia filtrado
    await page.getByTestId('open-calendar').click();
    await expect(page.getByTestId('cal-month')).toHaveText('Maio 2026'); // continua no mês em que estava
    await expect(page.getByTestId('cal-bets')).toHaveText('3');
    await page.getByTestId('cal-day-2026-05-12').click();
    await expect(titles(page)).toHaveText(['F5']);
    await expect(page.getByTestId('filter-count')).toHaveText('1');
    await cleanup();
  });

  test('Depósito e retirada mudam o Capital, mas não o lucro nem o ROI', async ({ page, api }) => {
    await freezeTime(page);
    const b = await api.bankroll({ name: `Transações ${uid()}` });
    await api.bet(b.id, { event: 'Base', stake: 100, odds: 2, status: 'won' }); // +100
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    const profit = page.getByTestId('kpi-profit');
    const roi = page.getByTestId('kpi-roi');
    const prog = page.getByTestId('kpi-progression');
    await expect(profit).toContainText('+R$ 100,00');
    await expect(roi).toContainText('100,00%');
    await expect(prog).toContainText('Capital: R$ 1.100,00');

    await bankrollMenu(page, 'Depósito / Retirada');
    const dlg = dialog(page);
    await expect(dlg).toContainText('Entram no capital atual e no TWR; não alteram lucro nem ROI.');
    await expect(dlg).toContainText('Nenhum depósito ou retirada registrado.');
    await page.getByTestId('tx-save').click();
    await expect(dlg.getByRole('alert')).toHaveText('Informe um valor maior que zero.');
    await page.getByTestId('tx-amount').fill('500');
    await dlg.getByLabel('Nota').fill('Aporte de teste');
    await page.getByTestId('tx-save').click();
    await expect(toast(page, 'Depósito registrado.')).toBeVisible();
    await expect(page.getByTestId('tx-list').locator('li')).toHaveCount(1);
    await expect(page.getByTestId('tx-list')).toContainText('Depósito');
    await expect(page.getByTestId('tx-list')).toContainText('+R$ 500,00');
    await expect(page.getByTestId('tx-list')).toContainText('Aporte de teste');

    // digitar o valor e SÓ ENTÃO escolher "Retirada": trocar o tipo não pode registrar nada sozinho
    await page.getByTestId('tx-amount').fill('200');
    await dlg.getByRole('radio', { name: 'Retirada' }).click();
    await expect(dlg.getByRole('radio', { name: 'Retirada' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(page.getByTestId('tx-list').locator('li')).toHaveCount(1);
    expect((await api.get(`/bankrolls/${b.id}/transactions`)).total).toBe(1);
    await expect(page.getByTestId('tx-amount')).toHaveValue('200');
    await page.getByTestId('tx-save').click();
    await expect(toast(page, 'Retirada registrada.')).toBeVisible();
    await expect(page.getByTestId('tx-list').locator('li')).toHaveCount(2);
    await expect(page.getByTestId('tx-list')).toContainText('−R$ 200,00');
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);

    // capital: 1100 + 500 − 200; lucro e ROI intactos
    await expect(prog).toContainText('Capital: R$ 1.400,00');
    await expect(profit).toContainText('+R$ 100,00');
    await expect(profit).toContainText('Apostado: R$ 100,00');
    await expect(roi).toContainText('100,00%');

    await page.getByTestId('open-stats').click();
    await expect(stat(page, 'Depósitos')).toHaveText('R$ 500,00');
    await expect(stat(page, 'Retiradas')).toHaveText('R$ 200,00');
    await expect(stat(page, 'Capital atual')).toHaveText('R$ 1.400,00');
    await expect(stat(page, 'Lucro total')).toHaveText('+R$ 100,00');
    await expect(stat(page, 'ROI')).toHaveText('100,00%');
    await page.keyboard.press('Escape');

    // o card na lista de bankrolls mostra o mesmo capital e o mesmo ROI
    const summary = (await api.get(`/bankrolls/${b.id}`)).summary;
    expect(summary).toMatchObject({ profit: 100, roi: 1, currentCapital: 1400 });

    // excluir a retirada devolve os 200
    await bankrollMenu(page, 'Depósito / Retirada');
    await page
      .getByTestId('tx-list')
      .locator('li')
      .filter({ hasText: 'Retirada' })
      .getByRole('button', { name: 'Excluir transação' })
      .click();
    await expect(page.getByTestId('tx-list').locator('li')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(prog).toContainText('Capital: R$ 1.600,00');
    await expect(profit).toContainText('+R$ 100,00');
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('Formulário padrão preenche a nova aposta', async ({ page, api }) => {
    await freezeTime(page);
    const house = await api.lookup('bookmakers', `Casa padrão ${uid()}`);
    const b = await api.bankroll({ name: `Padrão ${uid()}` }); // unidade R$ 10
    await open(page, `/bankroll/${b.id}`, '[data-testid="bankroll-title"]');

    await page.getByTestId('add-bet').click();
    await expect(page.getByTestId('bet-stake')).toHaveValue('');
    await expect(page.getByTestId('select-bookmakers')).toHaveValue('');
    await page.keyboard.press('Escape');

    await bankrollMenu(page, 'Formulário padrão');
    await expect(dialog(page)).toContainText(
      'Valores que já vêm preenchidos ao adicionar uma aposta neste bankroll.',
    );
    await page.getByTestId('default-stake').fill('25');
    await dialog(page).getByTestId('select-bookmakers').selectOption(String(house.id));
    await page.getByTestId('default-form-save').click();
    await expect(toast(page, 'Formulário padrão salvo.')).toBeVisible();

    await page.getByTestId('add-bet').click();
    await expect(page.getByTestId('bet-stake')).toHaveValue('25');
    await expect(page.getByTestId('bet-units')).toHaveValue('2.5');
    await expect(page.getByTestId('select-bookmakers')).toHaveValue(String(house.id));
    await expect(
      page.getByTestId('bet-form').getByRole('radio', { name: 'Simples' }),
    ).toBeChecked();
    // com a odd, a aposta já sai pronta
    await page.getByTestId('bet-odds').fill('2');
    await page.getByTestId('bet-event').fill('Com padrão');
    await page.getByTestId('bet-save').click();
    await expect(rowByTitle(page, 'Com padrão')).toContainText('R$ 25,00');
    await expect(rowByTitle(page, 'Com padrão')).toContainText(house.name);

    // padrão de formato "Múltipla" e limpeza do resto
    await bankrollMenu(page, 'Formulário padrão');
    await expect(page.getByTestId('default-stake')).toHaveValue('25');
    await dialog(page).getByRole('button', { name: 'Limpar tudo' }).click();
    await expect(page.getByTestId('default-stake')).toHaveValue('');
    await dialog(page).getByLabel('Formato').selectOption('multiple');
    await page.getByTestId('default-form-save').click();
    await expect(toast(page, 'Formulário padrão salvo.').last()).toBeVisible();
    await page.getByTestId('add-bet').click();
    await expect(
      page.getByTestId('bet-form').getByRole('radio', { name: 'Múltipla' }),
    ).toBeChecked();
    await expect(page.getByTestId('bet-stake')).toHaveValue('');
    await expect(page.getByTestId('selection-1-odds')).toBeVisible();
    await page.keyboard.press('Escape');
    await api.delete(`/bankrolls/${b.id}`);
    await api.delete(`/bookmakers/${house.id}`);
  });

  test('Limite de stake avisa quando a aposta passa do percentual da banca', async ({
    page,
    api,
  }) => {
    await freezeTime(page);
    const b = await api.bankroll({ name: `Limite ${uid()}` }); // capital 1000, sem limite
    await open(page, `/bankroll/${b.id}`, '[data-testid="bankroll-title"]');
    const warning = page.getByTestId('stake-limit-warning');

    await page.getByTestId('add-bet').click();
    await page.getByTestId('bet-stake').fill('900');
    await expect(warning).toHaveCount(0); // sem limite não avisa
    await page.keyboard.press('Escape');

    await bankrollMenu(page, 'Limite de stake');
    await expect(dialog(page)).toContainText('Vazio = sem limite.');
    await page.getByTestId('limit-input').fill('150');
    await page.getByTestId('limit-save').click();
    await expect(dialog(page).getByRole('alert')).toHaveText('Use um percentual entre 0 e 100.');
    await page.getByTestId('limit-input').fill('5');
    await expect(dialog(page)).toContainText('Hoje: R$ 50,00 por aposta.');
    await page.getByTestId('limit-save').click();
    await expect(toast(page, 'Limite de stake salvo.')).toBeVisible();
    // o item do menu passa a mostrar o limite
    await page.getByTestId('menu-bankroll').click();
    await expect(menuItem(page, 'Limite 5%')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByTestId('add-bet').click();
    await page.getByTestId('bet-stake').fill('50');
    await expect(warning).toHaveCount(0); // no limite, não acima
    await page.getByTestId('bet-stake').fill('50,01');
    await expect(warning).toBeVisible();
    await expect(warning).toHaveText('Acima do limite de stake: 5% da banca = R$ 50,00.');
    await page.getByTestId('bet-stake').fill('60');
    await expect(warning).toBeVisible();
    await page.getByTestId('bet-stake').fill('40');
    await expect(warning).toHaveCount(0);
    // é um aviso, não um bloqueio: a aposta acima do limite é salva
    await page.getByTestId('bet-stake').fill('60');
    await page.getByTestId('bet-odds').fill('2');
    await page.getByTestId('bet-event').fill('Acima do limite');
    await page.getByTestId('bet-save').click();
    await expect(toast(page, 'Aposta adicionada.')).toBeVisible();
    await expect(rowByTitle(page, 'Acima do limite')).toHaveCount(1);

    // o limite acompanha o capital atual: 1000 − 60 em curso = 940 → 5% = 47
    await page.getByTestId('add-bet').click();
    await page.getByTestId('bet-stake').fill('48');
    await expect(warning).toHaveText('Acima do limite de stake: 5% da banca = R$ 47,00.');
    await page.keyboard.press('Escape');

    // remover o limite
    await bankrollMenu(page, 'Limite 5%');
    await expect(page.getByTestId('limit-input')).toHaveValue('5');
    await page.getByTestId('limit-input').fill('');
    await page.getByTestId('limit-save').click();
    await expect(toast(page, 'Limite de stake salvo.').last()).toBeVisible();
    await page.getByTestId('add-bet').click();
    await page.getByTestId('bet-stake').fill('900');
    await expect(warning).toHaveCount(0);
    await page.keyboard.press('Escape');
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('Personalizar a exibição liga e desliga colunas das linhas', async ({ page, api }) => {
    const { b, x, cleanup } = await seed(page, api, 'Exibição');
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    const f2 = rowByTitle(page, 'F2');
    // padrão: casa, odd, valor, ganho, lucro e data visíveis; comentário não
    await expect(f2).toContainText(x.name);
    await expect(f2).toContainText('Cotação');
    await expect(f2).toContainText('02/06/2026 12:00');
    await expect(f2).not.toContainText('linha ruim');

    await bankrollMenu(page, 'Personalizar a exibição');
    const dlg = dialog(page);
    await expect(dlg.getByRole('checkbox')).toHaveCount(10);
    await expect(dlg.getByLabel('Odd')).toBeChecked();
    await expect(dlg.getByLabel('Comentário')).not.toBeChecked();
    await dlg.getByLabel('Odd').uncheck();
    await dlg.getByLabel('Casa de aposta').uncheck();
    await dlg.getByLabel('Data').uncheck();
    await dlg.getByLabel('Lucro').uncheck();
    await dlg.getByLabel('Comentário').check();
    await page.getByTestId('display-save').click();
    await expect(toast(page, 'Exibição salva.')).toBeVisible();

    await expect(f2).not.toContainText('Cotação');
    await expect(f2).not.toContainText(x.name);
    await expect(f2).not.toContainText('02/06/2026');
    await expect(f2.getByText('Lucro', { exact: true })).toHaveCount(0);
    await expect(f2).toContainText('linha ruim');
    await expect(f2).toContainText('Valor'); // colunas não mexidas continuam
    await expect(f2).toContainText('Ganho');
    await expect(rowByTitle(page, 'F1')).toContainText('Sem comentário');

    // a preferência é do bankroll e fica salva
    await page.reload();
    await expect(f2).toContainText('linha ruim');
    await expect(f2).not.toContainText('Cotação');
    await bankrollMenu(page, 'Personalizar a exibição');
    await expect(dlg.getByLabel('Odd')).not.toBeChecked();
    await expect(dlg.getByLabel('Comentário')).toBeChecked();
    await dlg.getByLabel('Odd').check();
    await page.getByTestId('display-save').click();
    await expect(f2).toContainText('Cotação');
    await cleanup();
  });

  test('Exportar CSV dispara o download com as apostas (respeitando filtros)', async ({
    page,
    api,
  }) => {
    const { b, cleanup } = await seed(page, api, 'Exportar');
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');

    let dl = await downloadBankrollCsv(page);
    expect(dl.suggestedFilename()).toMatch(/\.csv$/);
    const csv = readFileSync(await dl.path(), 'utf8');
    const lines = csv
      .replace(/^\uFEFF/, '')
      .trim()
      .split(/\r?\n/);
    expect(lines).toHaveLength(6); // cabeçalho + 5 apostas
    expect(lines[0]).toContain('Data da aposta');
    expect(lines[0]).toContain('Evento');
    expect(lines[0]).toContain('Odd');
    for (const ev of ['F1', 'F2', 'F3', 'F4', 'F5']) expect(csv).toContain(ev);

    // com filtro, só o que está filtrado
    await open(page, `/bankroll/${b.id}?status=won`, '[data-testid="bet-row"]');
    dl = await downloadBankrollCsv(page);
    const filtered = readFileSync(await dl.path(), 'utf8')
      .trim()
      .split(/\r?\n/);
    expect(filtered).toHaveLength(4); // cabeçalho + F1, F3, F5
    expect(filtered.join('\n')).not.toContain('F2');
    await cleanup();
  });

  test('Importar CSV: mapeamento de colunas, pré-visualização e importação', async ({
    page,
    api,
  }) => {
    await freezeTime(page);
    const b = await api.bankroll({ name: `Importar ${uid()}` });
    const house = `Casa importada ${uid()}`;
    // "Quando" e "Preco" não são reconhecidos sozinhos: exigem mapeamento manual
    const csv = [
      'Quando;Jogo;Preco;Montante;Resultado;Casa',
      `01/06/2026 10:00;Import A;2,10;50,00;ganha;${house}`,
      `02/06/2026 11:30;Import B;1,80;20;perdida;${house}`,
      '03/06/2026 12:00;Import C;abc;10;pendente;',
      '',
    ].join('\r\n');
    await open(page, `/bankroll/${b.id}`, '[data-testid="bankroll-title"]');
    await toolsMenu(page, 'Importar apostas');
    const dlg = dialog(page);
    await expect(dlg.getByRole('heading', { name: 'Importar apostas' })).toBeVisible();
    await expect(page.getByTestId('import-confirm')).toBeDisabled();

    await page.getByTestId('import-file').setInputFiles({
      name: 'apostas.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv, 'utf8'),
    });
    await expect(page.getByTestId('import-preview')).toBeVisible();
    await expect(dlg).toContainText('apostas.csv');
    // sugestões automáticas pelos sinônimos de cabeçalho
    await expect(page.getByTestId('map-event')).toHaveValue('Jogo');
    await expect(page.getByTestId('map-stake')).toHaveValue('Montante');
    await expect(page.getByTestId('map-status')).toHaveValue('Resultado');
    await expect(page.getByTestId('map-bookmaker')).toHaveValue('Casa');
    await expect(page.getByTestId('map-odds')).toHaveValue('');
    await expect(page.getByTestId('map-placedAt')).toHaveValue('');
    // falta um campo obrigatório → não deixa importar
    await expect(dlg.getByRole('alert')).toHaveText('Mapeie as colunas obrigatórias: Odd.');
    await expect(page.getByTestId('import-confirm')).toBeDisabled();

    await page.getByTestId('map-odds').selectOption('Preco');
    await expect(dlg.getByRole('alert')).toHaveCount(0);
    await expect(page.getByTestId('import-valid')).toHaveText('2');
    await expect(page.getByTestId('import-errors')).toHaveText('1');
    await expect(dlg).toContainText('Linhas: 3');
    await expect(dlg).toContainText('Linha 4:'); // a linha com odd "abc"
    await page.getByTestId('map-placedAt').selectOption('Quando');
    await expect(page.getByTestId('map-placedAt')).toHaveValue('Quando');

    // pré-visualização
    const preview = page.getByTestId('import-preview').locator('table tbody tr');
    await expect(preview).toHaveCount(2);
    await expect(preview.nth(0)).toContainText('Import A');
    await expect(preview.nth(0)).toContainText('2.1');
    await expect(preview.nth(0)).toContainText('50');
    await expect(preview.nth(0)).toContainText('Ganha');
    await expect(preview.nth(0)).toContainText(house);
    await expect(preview.nth(1)).toContainText('Import B');
    await expect(preview.nth(1)).toContainText('Perdida');

    // nada foi gravado na pré-visualização
    expect((await api.get(`/bankrolls/${b.id}/bets`)).total).toBe(0);

    await expect(page.getByTestId('import-confirm')).toHaveText('Importar 2 apostas');
    await page.getByTestId('import-confirm').click();
    await expect(toast(page, '2 apostas importadas. 1 linha ignorada.')).toBeVisible();
    await expect(dlg).toHaveCount(0);

    await expect(titles(page)).toHaveText(['Import B', 'Import A']);
    const a = rowByTitle(page, 'Import A');
    await expect(a).toContainText('10:00'); // horário local do arquivo
    await expect(a).toContainText('2,10');
    await expect(a).toContainText('R$ 50,00');
    await expect(a).toContainText('R$ 55,00'); // 50 × 1,10
    await expect(a).toContainText(house); // a casa foi criada
    await expect(rowByTitle(page, 'Import B')).toContainText('R$ -20,00');
    await expect(page.getByTestId('kpi-profit')).toContainText('+R$ 35,00');
    const houses = (await api.get('/bookmakers')).data as {
      id: number;
      name: string;
      betCount: number;
    }[];
    const created = houses.find((h) => h.name === house)!;
    expect(created.betCount).toBe(2);
    await api.delete(`/bankrolls/${b.id}`);
    await api.delete(`/bookmakers/${created.id}`);
  });

  test('Importar um CSV exportado pelo próprio StakeForge funciona sem mapear nada', async ({
    page,
    api,
  }) => {
    const { b, cleanup } = await seed(page, api, 'Ida e volta');
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    const file = await (await downloadBankrollCsv(page)).path();

    const target = await api.bankroll({ name: `Destino ${uid()}` });
    await open(page, `/bankroll/${target.id}`, '[data-testid="bankroll-title"]');
    await toolsMenu(page, 'Importar apostas');
    await page.getByTestId('import-file').setInputFiles({
      name: 'export.csv',
      mimeType: 'text/csv',
      buffer: readFileSync(file),
    });
    await expect(page.getByTestId('import-valid')).toHaveText('5');
    await expect(page.getByTestId('import-errors')).toHaveText('0');
    await page.getByTestId('import-confirm').click();
    await expect(toast(page, '5 apostas importadas.')).toBeVisible();
    const months = page.getByTestId('month-toggle');
    await expect(months).toHaveCount(2);
    for (const month of await months.all()) {
      if ((await month.getAttribute('aria-expanded')) === 'false') await month.click();
    }
    await expect(rows(page)).toHaveCount(5);
    // mesmos números do bankroll de origem
    await expect(page.getByTestId('kpi-profit')).toContainText('+R$ 90,00');
    await expect(page.getByTestId('kpi-roi')).toContainText('50,00%');
    await expect(rowByTitle(page, 'F5').getByText('Múltipla', { exact: true })).toBeVisible();
    await expect(titles(page)).toHaveText(['F2', 'F1', 'F5', 'F4', 'F3']);
    await api.delete(`/bankrolls/${target.id}`);
    await cleanup();
  });

  test('Atalhos de teclado: N abre a nova aposta; F, E e C abrem filtros, estatísticas e calendário', async ({
    page,
    api,
  }) => {
    const b = await api.bankroll({ name: `Atalhos ${uid()}` });
    await open(page, `/bankroll/${b.id}`, '[data-testid="bankroll-title"]');
    await expect(page.getByTestId('add-bet')).toHaveAttribute('title', 'Atalho: N');

    await page.keyboard.press('n');
    await expect(page.getByTestId('bet-form')).toBeVisible();
    await expect(dialog(page).getByRole('heading', { name: 'Adicionar aposta' })).toBeVisible();
    // dentro do formulário a tecla é só texto: não abre outro painel
    await page.getByTestId('bet-event').fill('');
    await page.getByTestId('bet-event').pressSequentially('nfec');
    await expect(page.getByTestId('bet-event')).toHaveValue('nfec');
    await expect(dialog(page)).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);

    await page.keyboard.press('Shift+N'); // maiúscula também
    await expect(page.getByTestId('bet-form')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.keyboard.press('f');
    await expect(dialog(page).getByRole('heading', { name: 'Filtros' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('e');
    await expect(dialog(page).getByRole('heading', { name: 'Estatísticas' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('c');
    await expect(dialog(page).getByRole('heading', { name: 'Calendário' })).toBeVisible();
    await page.keyboard.press('Escape');

    // com Ctrl não dispara (Ctrl+N é do navegador)
    await page.keyboard.press('Control+e');
    await expect(dialog(page)).toHaveCount(0);
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('Editar bankroll pelo menu do detalhe', async ({ page, api }) => {
    const b = await api.bankroll({ name: `Detalhe editar ${uid()}` });
    await open(page, `/bankroll/${b.id}`, '[data-testid="bankroll-title"]');
    await bankrollMenu(page, 'Editar bankroll');
    await dialog(page).getByLabel('Nome').fill(`${b.name} v2`);
    await dialog(page).getByLabel('Unidade (valor)').fill('50');
    await page.getByTestId('bankroll-save').click();
    await expect(toast(page, 'Bankroll atualizado.')).toBeVisible();
    await expect(page.getByTestId('bankroll-title')).toHaveText(`${b.name} v2`);
    await expect(page.getByTestId('sidebar').getByTestId('nav-pinned')).toHaveText(`${b.name} v2`);
    await page.getByTestId('add-bet').click();
    await page.getByTestId('toggle-details').click();
    await expect(dialog(page)).toContainText('1 unidade = R$ 50,00');
    await page.keyboard.press('Escape');
    await api.delete(`/bankrolls/${b.id}`);
  });
});
