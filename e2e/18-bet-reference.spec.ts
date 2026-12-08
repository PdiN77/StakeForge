import { betAction, dialog, expect, open, rows, test } from './fixtures';

test('Contra (Lay): pesquisa, rascunho intacto no limite, edição, perda e exclusão @mobile', async ({
  page,
  api,
}) => {
  const bankroll = await api.bankroll();
  try {
    await open(page, `/bankroll/${bankroll.id}`, '[data-testid="add-bet"]');
    await page.getByTestId('add-bet').click();
    const form = page.getByTestId('bet-form');
    await form.getByTestId('select-bookmakers').click();
    const search = page.getByRole('combobox', { name: 'Pesquisar' });
    await expect(search).toBeFocused();
    await search.fill('casa sem resultados');
    await expect(page.getByText('Nenhum resultado')).toBeVisible();
    await search.press('Escape');
    await expect(form).toBeVisible();
    await expect(search).toHaveCount(0);
    await form.getByTestId('select-bookmakers').click();
    await search.fill('bet365');
    await search.press('ArrowDown');
    await search.press('Enter');
    await expect(form.getByTestId('select-bookmakers')).toHaveText('Bet365');

    const title = 'Lay de teste sem dinheiro real';
    await form.getByTestId('bet-event').fill(title);
    await form.getByTestId('bet-odds').fill('2,5');
    await form.getByTestId('bet-stake').fill('25');
    await form.getByRole('radio', { name: 'Contra (Lay)' }).click();
    await expect(form.getByTestId('bet-stake')).toHaveValue('');
    await form.getByTestId('bet-stake').fill('30');
    await form.getByRole('button', { name: /Limite de apostas/ }).click();
    const limits = page.getByRole('dialog', { name: 'Limite do número de apostas' });
    await expect(limits).toBeVisible();
    await expect(limits).toContainText('5.000');
    await limits.getByRole('button', { name: 'Fechar', exact: true }).click();
    await expect(form.getByTestId('bet-stake')).toHaveValue('30');
    await form.getByTestId('bet-save').click();
    await expect(rows(page).getByText(title)).toBeVisible();
    await expect(rows(page).first()).toContainText('45,00');
    await expect(rows(page).first()).toContainText('60,00');

    await betAction(page, title, 'Editar');
    await expect(form.getByRole('radio', { name: 'Contra (Lay)' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(form.getByTestId('bet-odds')).toHaveValue('2,500');
    await form.getByLabel('Estado').selectOption('lost');
    await form.getByTestId('bet-save').click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(rows(page).first()).toContainText(/R\$\s-45,00/);
    const stored = (await api.get(`/bankrolls/${bankroll.id}/bets`)).data[0];
    expect(stored).toMatchObject({
      stake: 30,
      odds: 2.5,
      status: 'lost',
      adjustments: { side: 'lay' },
    });
    await betAction(page, title, 'Remover');
    const deletion = page.getByRole('region', { name: 'Excluir apostas selecionadas' });
    await deletion.getByRole('checkbox', { name: 'Confirmar a exclusão' }).check();
    await deletion.getByRole('button', { name: 'Remover', exact: true }).click();
    await expect(rows(page).getByText(title)).toHaveCount(0);
  } finally {
    await api.delete(`/bankrolls/${bankroll.id}`);
  }
});

test('editar: percentual vazio ao abrir e Cashout consolidado no salvamento @mobile', async ({
  page,
  api,
}) => {
  const bankroll = await api.bankroll({ initialBankroll: 1000 });
  const title = 'Cashout fictício para conferir edição';
  try {
    await open(page, `/bankroll/${bankroll.id}`, '[data-testid="add-bet"]');
    await page.getByTestId('add-bet').click();
    const form = page.getByTestId('bet-form');
    const stake = form.getByTestId('bet-stake');
    const percent = form.getByTestId('bet-capital-percent');
    await form.getByTestId('bet-event').fill(title);
    await form.getByTestId('bet-odds').fill('2,5');
    await stake.fill('50');
    await expect(percent).toHaveValue('5,00');
    await percent.fill('4');
    await expect(stake).toHaveValue('40,00');
    await form.getByTestId('bet-save').click();
    await expect(rows(page).getByText(title)).toBeVisible();

    await betAction(page, title, 'Editar');
    await expect(stake).toHaveValue('40,00');
    await expect(percent).toHaveValue('');
    await form.getByRole('button', { name: 'Mais opções' }).click();
    const cashout = form.getByRole('checkbox', { name: 'Cashout', exact: true });
    const status = form.getByLabel('Estado');
    await status.selectOption('won');
    await cashout.check();
    await expect(status).toHaveValue('won');
    await status.selectOption('lost');
    await form.getByTestId('bet-cashout').fill('17,50');
    await form.getByTestId('bet-save').click();
    await expect(dialog(page)).toHaveCount(0);
    const stored = (await api.get(`/bankrolls/${bankroll.id}/bets`)).data[0];
    expect(stored).toMatchObject({ stake: 40, status: 'cashout', cashoutValue: 17.5 });

    await betAction(page, title, 'Editar');
    await expect(status).toHaveValue('cashout');
    await expect(percent).toHaveValue('');
    await cashout.uncheck();
    await expect(status).toHaveValue('pending');
    await cashout.check();
    await expect(form.getByTestId('bet-cashout')).toHaveValue('');
  } finally {
    await api.delete(`/bankrolls/${bankroll.id}`);
  }
});

test('Each-Way: persistência, ganho manual e campo desativado no Lay @mobile', async ({
  page,
  api,
}) => {
  const bankroll = await api.bankroll({ initialBankroll: 1000 });
  const title = 'Each-Way fictício para conferir ganho';
  const form = page.getByTestId('bet-form');
  const eachWay = form.getByRole('checkbox', { name: 'Each-Way' });
  const value = form.getByTestId('bet-each-way');
  try {
    await open(page, `/bankroll/${bankroll.id}`, '[data-testid="add-bet"]');
    await page.getByTestId('add-bet').click();
    await form.getByTestId('bet-event').fill(title);
    await form.getByTestId('bet-odds').fill('3,5');
    await form.getByTestId('bet-stake').fill('20');
    await form.getByRole('button', { name: 'Mais opções' }).click();
    await form.getByRole('checkbox', { name: 'Cashout', exact: true }).press('Tab');
    await expect(eachWay).toBeFocused();
    await eachWay.check();
    const size = (node: HTMLElement) => ({ width: node.offsetWidth, height: node.offsetHeight });
    const checkboxSize = await eachWay.evaluate(size);
    const fieldSize = await value.evaluate(size);
    expect(checkboxSize).toEqual({ width: 24, height: 24 });
    const contentWidth = await form.evaluate((node) => node.parentElement!.clientWidth - 32);
    expect(fieldSize).toEqual({
      width: contentWidth,
      height: 52,
    });
    const largeText = await page.addStyleTag({
      content: '[data-testid="bet-form"] * { font-size: 20px !important; }',
    });
    expect(await eachWay.evaluate(size)).toEqual(checkboxSize);
    expect(await value.evaluate(size)).toEqual(fieldSize);
    await largeText.evaluate((element) => element.remove());
    await form.getByRole('radio', { name: 'Contra (Lay)' }).click();
    await expect(eachWay).toBeDisabled();
    await expect(value).toBeDisabled();
    await form.getByRole('radio', { name: 'Simples' }).click();
    await expect(eachWay).toBeEnabled();
    await form.getByTestId('bet-stake').fill('20');
    await value.fill('56,40');
    await form.getByTestId('bet-save').click();
    const row = rows(page).filter({ hasText: title });
    await expect(row.getByText(/R\$\s0,00/)).toHaveCount(2);

    await betAction(page, title, 'Editar');
    await expect(eachWay).toBeChecked();
    await expect(value).toHaveValue('56,40');
    await form.getByLabel('Estado').selectOption('won');
    await form.getByTestId('bet-save').click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(row).toContainText('56,40');
    await expect(row).toContainText('36,40');
    const stored = (await api.get(`/bankrolls/${bankroll.id}/bets`)).data[0];
    expect(stored).toMatchObject({
      status: 'won',
      profit: 36.4,
      adjustments: { eachWayReturn: 56.4 },
    });
  } finally {
    await api.delete(`/bankrolls/${bankroll.id}`);
  }
});

test('Cancelado neutraliza a seleção sem apagar os seus dados e respeita o formato ao liquidar @mobile', async ({
  page,
  api,
}) => {
  const bankroll = await api.bankroll();
  try {
    await open(page, `/bankroll/${bankroll.id}`, '[data-testid="add-bet"]');
    const form = page.getByTestId('bet-form');
    await page.getByTestId('add-bet').click();
    await form.getByTestId('bet-event').fill('Primeira seleção de controle');
    await form.getByTestId('bet-odds').fill('2');
    await form.getByLabel('Estado', { exact: true }).selectOption('won');
    await form.getByTestId('add-selection').click();
    await form.getByLabel('Evento da seleção 2').fill('Segunda seleção de controle');
    await form.getByTestId('selection-1-odds').fill('3');
    await form.getByTestId('selection-1-status').selectOption({ label: 'Cancelado' });
    await form.getByTestId('amount-multiple').getByLabel('Valor (R$)').fill('10');
    await form.getByTestId('bet-save').click();
    const total = rows(page).filter({ hasText: 'Múltipla 2 Apostas' });
    await expect(total).toContainText('6,000');
    await expect(total).toContainText('R$ 20,00');
    await expect(total).toContainText('Ganha');
    await betAction(page, 'Múltipla 2 Apostas', 'Editar');
    await expect(form.locator('[data-testid^="selection-"][data-testid$="-odds"]')).toHaveCount(2);
    await expect(form.getByTestId('selection-1-status')).toHaveValue('cancelled');
    const first = form.getByRole('button', { name: /Seleção 1/ }).first();
    if ((await first.getAttribute('aria-expanded')) !== 'true') await first.click();
    await form.getByTestId('selection-0-status').selectOption('cancelled');
    await form.getByTestId('bet-save').click();
    await expect(total).toContainText('Cancelado');
    await expect(total.getByRole('button', { name: /Ganho/ })).toContainText('R$ 0,00');

    await page.getByTestId('add-bet').click();
    await expect(form.locator('[data-testid^="selection-"][data-testid$="-odds"]')).toHaveCount(0);
    await form.getByTestId('bet-odds').fill('2');
    await form.getByLabel('Estado', { exact: true }).selectOption('won');
    for (const [i, odds] of [
      [1, '3'],
      [2, '4'],
    ] as const) {
      await form.getByTestId('add-selection').click();
      await form.getByTestId(`selection-${i}-odds`).fill(odds);
      await form.getByTestId(`selection-${i}-status`).selectOption('cancelled');
    }
    await form.getByRole('radio', { name: 'Sistema' }).click();
    await form.getByRole('button', { name: '2/3' }).click();
    await form.getByRole('textbox', { name: '2/3' }).fill('7');
    await form.getByTestId('bet-save').click();
    const system = rows(page).filter({ hasText: 'Sistema 3 Apostas' });
    await expect(system.getByRole('button', { name: /Cotação/ })).toContainText('5,000');
    await expect(system.getByRole('button', { name: /Ganho/ })).toContainText('R$ 35,00');
  } finally {
    await api.delete(`/bankrolls/${bankroll.id}`);
  }
});

test('Escolhas múltiplas grava Simples x2 e Múltipla com valores independentes @mobile', async ({
  page,
  api,
}) => {
  const bankroll = await api.bankroll({ initialBankroll: 1000 });
  const form = page.getByTestId('bet-form');
  try {
    await open(page, `/bankroll/${bankroll.id}`, '[data-testid="add-bet"]');
    await page.getByTestId('add-bet').click();
    await form.getByTestId('bet-event').fill('Primeira seleção fictícia');
    await form.getByTestId('bet-odds').fill('1,8');
    await form.getByTestId('add-selection').click();
    await expect(form.getByTestId('selection-0')).toBeHidden();
    await expect(form.getByTestId('selection-1')).toBeVisible();
    await form.getByLabel('Evento da seleção 2').fill('Segunda seleção fictícia');
    await form.getByTestId('selection-1-odds').fill('2,1');
    const multiple = form.getByRole('switch', { name: 'Escolhas múltiplas' });
    await expect(multiple).not.toBeChecked();
    await expect(form.getByRole('radio', { name: 'Múltipla' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await multiple.check();
    await form.getByRole('button', { name: 'Simples x2', exact: true }).click();
    await form.getByTestId('amount-multiple').getByLabel('Valor (R$)').fill('22');
    await form.getByTestId('bet-save').click();
    await expect(form.getByTestId('amount-simple').getByRole('alert')).toBeVisible();
    expect((await api.get(`/bankrolls/${bankroll.id}/bets`)).total).toBe(0);
    await form.getByTestId('amount-simple').getByLabel('Valor (R$)').fill('11');
    await form.getByTestId('bet-save').click();
    await expect(rows(page)).toHaveCount(3);
    await expect(rows(page).filter({ hasText: '2 Apostas' })).toContainText('83,16');
    const list = (await api.get(`/bankrolls/${bankroll.id}/bets`)).data;
    expect(list).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: 'Primeira seleção fictícia',
          type: 'single',
          stake: 11,
          odds: 1.8,
        }),
        expect.objectContaining({
          event: 'Segunda seleção fictícia',
          type: 'single',
          stake: 11,
          odds: 2.1,
        }),
        expect.objectContaining({ type: 'multiple', stake: 22, odds: 3.78 }),
      ]),
    );
  } finally {
    await api.delete(`/bankrolls/${bankroll.id}`);
  }
});

test('Sistema 2/3: R$ 5 por combinação grava R$ 15; editar para R$ 6 grava R$ 18 @mobile', async ({
  page,
  api,
}) => {
  const bankroll = await api.bankroll();
  const form = page.getByTestId('bet-form');
  try {
    await open(page, `/bankroll/${bankroll.id}`, '[data-testid="add-bet"]');
    await page.getByTestId('add-bet').click();
    await form.getByTestId('bet-odds').fill('2');
    await form.getByTestId('add-selection').click();
    await form.getByTestId('selection-1-odds').fill('3');
    await form.getByTestId('add-selection').click();
    await form.getByTestId('selection-2-odds').fill('4');
    await form.getByRole('radio', { name: 'Sistema', exact: true }).click();
    const unit = form.getByTestId('system-stake-2/3');
    await expect(unit).toHaveCount(0);
    await form.getByRole('button', { name: '2/3', exact: true }).click();
    await unit.fill('5');
    await form.getByTestId('bet-save').click();
    const title = 'Sistema 3 Apostas';
    const row = rows(page).filter({ hasText: title });
    await expect(row).toContainText('130,00');
    await expect(row).toContainText('115,00');

    await betAction(page, title, 'Editar');
    await expect(form.getByTestId('selection-0')).toBeHidden();
    await expect(form.getByRole('radio', { name: 'Múltipla', exact: true })).toBeDisabled();
    await expect(unit).toHaveValue('5,00');
    await unit.fill('6');
    await form.getByTestId('bet-save').click();
    await expect(row).toContainText('156,00');
    await expect(row).toContainText('138,00');
    const stored = (await api.get(`/bankrolls/${bankroll.id}/bets`)).data[0];
    expect(stored).toMatchObject({ type: 'system', systemSizes: [2], stake: 18 });
  } finally {
    await api.delete(`/bankrolls/${bankroll.id}`);
  }
});
