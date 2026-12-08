import type { Page } from '@playwright/test';
import { Api, dialog, expect, menuItem, open, test, toast, uid } from './fixtures';

/** Dois bankrolls: BRL com lucro +100 (100 @ 2,00) e EUR com lucro +50 (50 @ 2,00), e 1 perdida de 10 no EUR. */
async function seed(api: Api) {
  const id = uid();
  const brl = await api.bankroll({ name: `Real ${id}`, currency: 'BRL', initialBankroll: 1000 });
  const eur = await api.bankroll({ name: `Euro ${id}`, currency: 'EUR', initialBankroll: 500 });
  await api.bets(brl.id, [
    {
      event: 'BRL ganha',
      stake: 100,
      odds: 2,
      status: 'won',
      placedAt: '2026-06-01T15:00:00.000Z',
    },
    {
      event: 'BRL ganha 2',
      stake: 50,
      odds: 2,
      status: 'lost',
      placedAt: '2026-06-03T15:00:00.000Z',
    },
    {
      event: 'BRL ganha 3',
      stake: 50,
      odds: 2,
      status: 'won',
      placedAt: '2026-06-05T15:00:00.000Z',
    },
  ]); // +100 −50 +50 = +100 em 3 apostas, 200 apostados
  await api.bets(eur.id, [
    { event: 'EUR ganha', stake: 60, odds: 2, status: 'won', placedAt: '2026-06-02T15:00:00.000Z' },
    {
      event: 'EUR perdida',
      stake: 10,
      odds: 2,
      status: 'lost',
      placedAt: '2026-06-04T15:00:00.000Z',
    },
  ]); // +60 −10 = +50 em 2 apostas, 70 apostados
  const cleanup = async () => {
    await api.delete(`/bankrolls/${brl.id}`);
    await api.delete(`/bankrolls/${eur.id}`);
  };
  return { brl, eur, cleanup };
}
const card = (page: Page, name: string) =>
  page
    .locator('[data-testid^="sheet-card-"]')
    .filter({ has: page.getByTestId('sheet-link').getByText(name, { exact: true }) });

test.describe('Balanços', () => {
  test('grava, reabre, edita e remove um balanço sem apagar os bankrolls', async ({
    page,
    api,
  }) => {
    const { brl, eur, cleanup } = await seed(api);
    try {
      const name = `Balanço descartável ${uid()}`;
      const edited = `${name} editado`;
      await open(page, '/balancesheets', '[data-testid="add-sheet"]');
      await page.getByTestId('add-sheet').click();
      const form = dialog(page);
      await form.getByTestId('sheet-name').fill(name);
      await form.getByLabel(`${brl.name} (BRL)`).check();
      await form.getByLabel(`${eur.name} (EUR)`).check();
      await form.getByTestId('sheet-save').click();
      await expect(page.getByTestId('sheet-title')).toHaveText(name);
      const path = new URL(page.url()).pathname;
      await page.reload();
      await page.getByTestId('sheet-edit').click();
      await expect(form.getByLabel(`${brl.name} (BRL)`)).toBeChecked();
      await expect(form.getByLabel(`${eur.name} (EUR)`)).toBeChecked();
      await form.getByTestId('sheet-name').fill(edited);
      await form.getByTestId('sheet-save').click();
      await expect(page.getByTestId('sheet-title')).toHaveText(edited);
      expect(await api.get(path)).toMatchObject({ name: edited, bankrollIds: [brl.id, eur.id] });
      await open(page, '/balancesheets', '[data-testid="add-sheet"]');
      await card(page, edited)
        .getByRole('button', { name: `Opções de ${edited}` })
        .click();
      await menuItem(page, 'Excluir').click();
      await page.getByTestId('confirm-action').click();
      await expect(card(page, edited)).toHaveCount(0);
      expect((await api.get(`/bankrolls/${brl.id}`)).name).toBe(brl.name);
      expect((await api.get(`/bankrolls/${eur.id}`)).name).toBe(eur.name);
    } finally {
      await cleanup();
    }
  });

  test('criar com duas moedas → aviso e visão por moeda; informar taxas → visão consolidada; editar; excluir', async ({
    page,
    api,
  }) => {
    const { brl, eur, cleanup } = await seed(api);
    const name = `Balanço ${uid()}`;
    await open(page, '/balancesheets', '[data-testid="add-sheet"]');
    await page.getByTestId('add-sheet').click();
    const dlg = dialog(page);
    await expect(dlg.getByRole('heading', { name: 'Adicionar balanço' })).toBeVisible();

    // validação
    await page.getByTestId('sheet-save').click();
    await expect(dlg.getByRole('alert')).toHaveText([
      'Informe o nome do balanço.',
      'Selecione ao menos um bankroll.',
    ]);
    await page.getByTestId('sheet-name').fill(name);

    // um só bankroll: sem bloco de moedas
    await dlg.getByLabel(`${brl.name} (BRL)`).check();
    await expect(page.getByTestId('sheet-rates')).toHaveCount(0);
    // segunda moeda: aparece o aviso com o campo de taxa
    await dlg.getByLabel(`${eur.name} (EUR)`).check();
    await expect(page.getByTestId('sheet-rates')).toBeVisible();
    await expect(page.getByTestId('sheet-rates')).toContainText('Moedas diferentes');
    await expect(page.getByTestId('sheet-rates')).toContainText(
      'Sem taxa, o balanço mostra os números separados por moeda.',
    );
    await expect(dlg.getByLabel('Moeda do balanço')).toHaveValue('BRL');
    await expect(dlg.getByLabel('1 EUR = quantos BRL?')).toBeVisible();
    // salva SEM taxa
    await page.getByTestId('sheet-save').click();
    await expect(toast(page, 'Balanço criado.')).toBeVisible();
    await expect(page).toHaveURL(/\/balancesheets\/\d+$/);
    const sheetId = Number(page.url().split('/').pop());
    await expect(page.getByTestId('sheet-title')).toHaveText(name);

    // ---- moedas misturadas: aviso + um bloco por moeda ----
    const warning = page.getByTestId('mixed-warning');
    await expect(warning).toBeVisible();
    await expect(warning).toContainText('Este balanço mistura moedas (BRL, EUR).');
    await expect(warning).toContainText(
      'separados por moeda até você informar a taxa de conversão',
    );
    await expect(page.getByTestId('consolidated')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Analyzer' })).toHaveCount(0); // sem moeda única não há Analyzer
    await expect(page.getByTestId('group-BRL-bets')).toContainText('3');
    await expect(page.getByTestId('group-BRL-profit')).toContainText('+R$ 100,00');
    await expect(page.getByTestId('group-BRL-profit')).toContainText('Apostado: R$ 200,00');
    await expect(page.getByTestId('group-BRL')).toContainText('50,00%'); // ROI 100 / 200
    await expect(page.getByTestId('group-BRL')).toContainText('Capital: R$ 1.100,00');
    await expect(page.getByTestId('group-EUR-bets')).toContainText('2');
    await expect(page.getByTestId('group-EUR-profit')).toContainText('+€ 50,00');
    await expect(page.getByTestId('group-EUR-profit')).toContainText('Apostado: € 70,00');
    await expect(page.getByTestId('group-EUR')).toContainText('Capital: € 550,00');
    await expect(page.getByTestId('group-BRL').locator('path.recharts-area-curve')).toHaveCount(1);
    await expect(page.getByTestId('group-EUR').locator('path.recharts-area-curve')).toHaveCount(1);
    // tabela por bankroll, cada um na sua moeda
    const table = page.getByTestId('sheet-table');
    await expect(table.locator('tbody tr')).toHaveCount(2);
    await expect(table.locator('tbody tr').filter({ hasText: brl.name })).toContainText(
      '+R$ 100,00',
    );
    await expect(table.locator('tbody tr').filter({ hasText: eur.name })).toContainText('+€ 50,00');

    // na lista, o card avisa das moedas sem conversão
    await page.getByRole('link', { name: 'Balanços' }).first().click();
    await expect(card(page, name)).toContainText('Moedas sem conversão: BRL, EUR');
    await expect(card(page, name)).toContainText(`${brl.name} · ${eur.name}`);
    await card(page, name).getByTestId('sheet-link').click();

    // ---- informar a taxa: 1 EUR = 6 BRL ----
    await page.getByTestId('set-rates').click();
    await expect(dlg.getByRole('heading', { name: 'Editar balanço' })).toBeVisible();
    await expect(page.getByTestId('sheet-name')).toHaveValue(name);
    await expect(dlg.getByLabel(`${brl.name} (BRL)`)).toBeChecked();
    await expect(dlg.getByLabel(`${eur.name} (EUR)`)).toBeChecked();
    await page.getByTestId('rate-EUR').fill('6');
    await page.getByTestId('sheet-save').click();
    await expect(toast(page, 'Balanço atualizado.')).toBeVisible();

    // ---- visão consolidada em BRL: 100 + 50 × 6 = 400 ----
    await expect(page.getByTestId('mixed-warning')).toHaveCount(0);
    await expect(page.getByTestId('converted-note')).toHaveText(
      'Valores convertidos para BRL pelas taxas informadas.',
    );
    await expect(page.getByTestId('group-BRL')).toHaveCount(0);
    await expect(page.getByTestId('group-EUR')).toHaveCount(0);
    await expect(page.getByTestId('consolidated-bets')).toContainText('5');
    await expect(page.getByTestId('consolidated-profit')).toContainText('+R$ 400,00');
    await expect(page.getByTestId('consolidated-profit')).toContainText('Apostado: R$ 620,00'); // 200 + 70 × 6
    await expect(page.getByTestId('consolidated')).toContainText('64,52%'); // ROI 400 / 620
    await expect(page.getByTestId('consolidated')).toContainText('Sucesso: 60,00%'); // 3 de 5
    await expect(page.getByTestId('consolidated')).toContainText('Capital: R$ 4.400,00'); // 1000 + 500 × 6 + 400
    await expect(page.getByTestId('consolidated')).toContainText('10,00%'); // progressão 400 / 4000
    await expect(page.getByTestId('consolidated').locator('path.recharts-area-curve')).toHaveCount(
      1,
    );
    // a tabela por bankroll continua na moeda de cada um
    await expect(table.locator('tbody tr').filter({ hasText: eur.name })).toContainText('+€ 50,00');
    // com moeda única o Analyzer do balanço fica disponível
    await page.getByRole('link', { name: 'Analyzer' }).click();
    await expect(page).toHaveURL(new RegExp(`/analyzer\\?sheet=${sheetId}`));
    await expect(page.getByTestId('analyzer-source')).toHaveText(`${name} · BRL`);
    await expect(page.getByTestId('an-profit')).toContainText('+R$ 400,00');
    await expect(page.getByTestId('an-bets')).toContainText('5');

    // trocar a moeda do balanço para EUR: 1 BRL = 0,2 EUR → 50 + 100 × 0,2 = 70
    await open(page, `/balancesheets/${sheetId}`, '[data-testid="consolidated"]');
    await page.getByTestId('sheet-edit').click();
    await expect(page.getByTestId('rate-EUR')).toHaveValue('6');
    await dlg.getByLabel('Moeda do balanço').selectOption('EUR');
    await expect(dlg.getByLabel('1 BRL = quantos EUR?')).toBeVisible();
    await page.getByTestId('rate-BRL').fill('0,2');
    await page.getByTestId('sheet-save').click();
    await expect(page.getByTestId('converted-note')).toHaveText(
      'Valores convertidos para EUR pelas taxas informadas.',
    );
    await expect(page.getByTestId('consolidated-profit')).toContainText('+€ 70,00');
    await expect(page.getByTestId('consolidated-profit')).toContainText('Apostado: € 110,00'); // 70 + 200 × 0,2

    // ---- editar: renomear e tirar o bankroll em euros → balanço de moeda única ----
    const renamed = `${name} (só reais)`;
    await page.getByTestId('sheet-edit').click();
    await page.getByTestId('sheet-name').fill(renamed);
    await dlg.getByLabel(`${eur.name} (EUR)`).uncheck();
    await expect(page.getByTestId('sheet-rates')).toHaveCount(0);
    await page.getByTestId('sheet-save').click();
    await expect(toast(page, 'Balanço atualizado.').last()).toBeVisible();
    await expect(page.getByTestId('sheet-title')).toHaveText(renamed);
    await expect(page.getByTestId('converted-note')).toHaveCount(0);
    await expect(page.getByTestId('consolidated-profit')).toContainText('+R$ 100,00');
    await expect(page.getByTestId('consolidated-bets')).toContainText('3');
    await expect(table.locator('tbody tr')).toHaveCount(1);
    // o link da tabela leva ao bankroll
    await table.getByRole('link', { name: brl.name }).click();
    await expect(page).toHaveURL(new RegExp(`/bankroll/${brl.id}$`));

    // ---- excluir pela lista ----
    await open(page, '/balancesheets', '[data-testid="add-sheet"]');
    await expect(card(page, renamed)).toContainText('Moeda: BRL');
    await card(page, renamed)
      .getByRole('button', { name: `Opções de ${renamed}` })
      .click();
    await menuItem(page, 'Excluir').click();
    await expect(dialog(page)).toContainText(
      `O balanço "${renamed}" será apagado. Os bankrolls continuam intactos.`,
    );
    await dialog(page).getByRole('button', { name: 'Cancelar' }).click();
    await expect(card(page, renamed)).toHaveCount(1);
    await card(page, renamed)
      .getByRole('button', { name: `Opções de ${renamed}` })
      .click();
    await menuItem(page, 'Excluir').click();
    await page.getByTestId('confirm-action').click();
    await expect(toast(page, 'Balanço excluído.')).toBeVisible();
    await expect(card(page, renamed)).toHaveCount(0);
    // os bankrolls continuam lá
    expect((await api.get(`/bankrolls/${brl.id}`)).name).toBe(brl.name);
    expect((await api.get(`/bankrolls/${eur.id}`)).name).toBe(eur.name);
    await cleanup();
  });

  test('criar já com a taxa abre direto na visão consolidada; editar pelo menu do card', async ({
    page,
    api,
  }) => {
    const { brl, eur, cleanup } = await seed(api);
    const name = `Com taxa ${uid()}`;
    await open(page, '/balancesheets', '[data-testid="add-sheet"]');
    await page.getByTestId('add-sheet').click();
    const dlg = dialog(page);
    await page.getByTestId('sheet-name').fill(name);
    await dlg.getByLabel(`${brl.name} (BRL)`).check();
    await dlg.getByLabel(`${eur.name} (EUR)`).check();
    await page.getByTestId('rate-EUR').fill('5,5');
    await page.getByTestId('sheet-save').click();
    await expect(page.getByTestId('consolidated-profit')).toContainText('+R$ 375,00'); // 100 + 50 × 5,5
    await expect(page.getByTestId('mixed-warning')).toHaveCount(0);
    const id = Number(page.url().split('/').pop());
    expect(await api.get(`/balancesheets/${id}`)).toMatchObject({
      name,
      baseCurrency: 'BRL',
      rates: { EUR: 5.5 },
      mode: 'converted',
      currency: 'BRL',
    });

    await open(page, '/balancesheets', '[data-testid="add-sheet"]');
    await expect(card(page, name)).toContainText('Moeda: BRL');
    await card(page, name)
      .getByRole('button', { name: `Opções de ${name}` })
      .click();
    await menuItem(page, 'Editar').click();
    await expect(page.getByTestId('rate-EUR')).toHaveValue('5.5');
    // apagar a taxa devolve o balanço ao modo "moedas misturadas"
    await page.getByTestId('rate-EUR').fill('');
    await page.getByTestId('sheet-save').click();
    await expect(toast(page, 'Balanço atualizado.')).toBeVisible();
    await expect(page).toHaveURL(/\/balancesheets$/); // editar pela lista não navega
    await expect(card(page, name)).toContainText('Moedas sem conversão: BRL, EUR');
    await api.delete(`/balancesheets/${id}`);
    await cleanup();
  });
});
