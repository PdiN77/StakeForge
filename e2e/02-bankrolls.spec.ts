import { dialog, expect, menuItem, open, rows, test, toast, uid } from './fixtures';

test.describe('Bankrolls', () => {
  test('lista os cards com ROI, Progressão, capital e número de apostas', async ({ page, api }) => {
    // 1000 de banca; 1 ganha (100 @ 2,00 → +100) e 1 pendente de 50 (o capital atual desconta o valor em curso)
    const b = await api.bankroll({ name: `Card ${uid()}` });
    await api.bets(b.id, [
      { event: 'Ganha', stake: 100, odds: 2, status: 'won' },
      { event: 'Aberta', stake: 50, odds: 3 },
    ]);
    await open(page, '/bankrolls', `[data-testid="bankroll-card-${b.id}"]`);
    const card = page.getByTestId(`bankroll-card-${b.id}`);
    await expect(card.getByTestId('bankroll-link')).toHaveText(b.name);
    await expect(card.getByText('ROI', { exact: true })).toBeVisible();
    await expect(card.getByText('Progressão', { exact: true })).toBeVisible();
    await expect(card.getByTestId('card-roi')).toHaveText('100,00%'); // 100 / 100 liquidados
    await expect(card.getByTestId('card-progression')).toHaveText('10,00%'); // 100 / 1000
    await expect(card).toContainText('Capital: R$ 1.050,00'); // 1000 + 100 − 50 em curso
    await expect(card).toContainText('2 apostas');
    await expect(card.getByTestId('card-roi')).toHaveClass(/text-pos/);

    // os dois bankrolls de demonstração também aparecem
    await expect(
      page.getByTestId('bankroll-link').filter({ hasText: 'Futebol Valor' }),
    ).toBeVisible();
    await expect(
      page.getByTestId('bankroll-link').filter({ hasText: 'NBA & Tênis' }),
    ).toBeVisible();
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('"X apostas em pendente" abre o detalhe filtrado por pendentes', async ({ page, api }) => {
    const b = await api.bankroll({ name: `Pendentes ${uid()}` });
    await api.bets(b.id, [
      { event: 'Aberta 1', stake: 10, placedAt: '2026-06-10T15:00:00.000Z' },
      { event: 'Aberta 2', stake: 10, placedAt: '2026-06-11T15:00:00.000Z' },
      { event: 'Liquidada', stake: 10, status: 'lost', placedAt: '2026-06-12T15:00:00.000Z' },
    ]);
    await open(page, '/bankrolls', `[data-testid="bankroll-card-${b.id}"]`);
    const link = page.getByTestId(`bankroll-card-${b.id}`).getByTestId('card-pending');
    await expect(link).toHaveText('2 apostas em pendente');
    await link.click();
    await expect(page).toHaveURL(new RegExp(`/bankroll/${b.id}\\?status=pending$`));
    await expect(rows(page)).toHaveCount(2);
    await expect(page.getByTestId('bet-title')).toHaveText(['Aberta 2', 'Aberta 1']);
    await expect(page.getByTestId('active-filters')).toContainText('Pendente');
    await expect(page.getByTestId('kpi-bets')).toContainText('2');
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('bankroll sem pendentes não mostra o link de pendentes', async ({ page, api }) => {
    const b = await api.bankroll({ name: `Sem pendentes ${uid()}` });
    await api.bet(b.id, { stake: 10, status: 'won' });
    await open(page, '/bankrolls', `[data-testid="bankroll-card-${b.id}"]`);
    await expect(page.getByTestId(`bankroll-card-${b.id}`).getByTestId('card-pending')).toHaveCount(
      0,
    );
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('criar: valida o nome, salva e abre o detalhe do novo bankroll', async ({ page, api }) => {
    const name = `Criado pela UI ${uid()}`;
    await open(page, '/bankrolls', '[data-testid="add-bankroll"]');
    await page.getByTestId('add-bankroll').click();
    const dlg = dialog(page);
    await expect(dlg.getByRole('heading', { name: 'Adicionar bankroll' })).toBeVisible();

    await page.getByTestId('bankroll-save').click();
    await expect(dlg.getByRole('alert')).toHaveText('Informe o nome do bankroll.');
    await expect(dlg.getByLabel('Nome')).toHaveAttribute('aria-invalid', 'true');

    await dlg.getByLabel('Nome').fill(name);
    await dlg.getByLabel('Moeda').selectOption('USD');
    await dlg.getByLabel('Banca inicial').fill('-5');
    await page.getByTestId('bankroll-save').click();
    await expect(dlg.getByRole('alert')).toHaveText(
      'A banca inicial deve ser um número maior ou igual a zero.',
    );
    await dlg.getByLabel('Banca inicial').fill('2500,50');
    await dlg.getByLabel('Limite de stake (% da banca)').fill('150');
    await page.getByTestId('bankroll-save').click();
    await expect(dlg.getByRole('alert')).toHaveText('Use um percentual entre 0 e 100.');
    await dlg.getByLabel('Limite de stake (% da banca)').fill('5');
    await dlg.getByLabel('Unidade (valor)').fill('25');
    await dlg.getByLabel('Descrição').fill('Criado no teste E2E');
    await page.getByTestId('bankroll-save').click();

    await expect(toast(page, 'Bankroll criado.')).toBeVisible();
    await expect(page).toHaveURL(/\/bankroll\/\d+$/);
    await expect(page.getByTestId('bankroll-title')).toHaveText(name);
    await expect(page.getByText('USD · Banca inicial US$ 2.500,50')).toBeVisible();
    await expect(page.getByText('Nenhuma aposta ainda')).toBeVisible();

    const id = Number(page.url().split('/').pop());
    const saved = await api.get(`/bankrolls/${id}`);
    expect(saved).toMatchObject({
      name,
      currency: 'USD',
      initialBankroll: 2500.5,
      stakeLimitPct: 5,
      unitValue: 25,
      description: 'Criado no teste E2E',
    });
    await api.delete(`/bankrolls/${id}`);
  });

  test('editar pelo menu do card atualiza nome e banca', async ({ page, api }) => {
    const b = await api.bankroll({ name: `Editar ${uid()}` });
    await open(page, '/bankrolls', `[data-testid="bankroll-card-${b.id}"]`);
    const card = page.getByTestId(`bankroll-card-${b.id}`);
    await card.getByTestId('bankroll-menu').click();
    await menuItem(page, 'Editar').click();
    const dlg = dialog(page);
    await expect(dlg.getByRole('heading', { name: 'Editar bankroll' })).toBeVisible();
    await expect(dlg.getByLabel('Nome')).toHaveValue(b.name);
    await expect(dlg.getByLabel('Banca inicial')).toHaveValue('1000');
    const renamed = `${b.name} (editado)`;
    await dlg.getByLabel('Nome').fill(renamed);
    await dlg.getByLabel('Banca inicial').fill('2000');
    await page.getByTestId('bankroll-save').click();
    await expect(toast(page, 'Bankroll atualizado.')).toBeVisible();
    await expect(page).toHaveURL(/\/bankrolls$/); // editar não navega
    await expect(card.getByTestId('bankroll-link')).toHaveText(renamed);
    await expect(card).toContainText('Capital: R$ 2.000,00');
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('arquivar tira o card da lista ativa; desarquivar devolve', async ({ page, api }) => {
    const b = await api.bankroll({ name: `Arquivar ${uid()}` });
    await open(page, '/bankrolls', `[data-testid="bankroll-card-${b.id}"]`);
    const card = page.getByTestId(`bankroll-card-${b.id}`);
    await expect(page.getByTestId('toggle-archived')).toHaveText('Arquivados (0)');

    await card.getByTestId('bankroll-menu').click();
    await menuItem(page, 'Arquivar').click();
    await expect(toast(page, 'Bankroll arquivado.')).toBeVisible();
    await expect(card).toHaveCount(0);
    await expect(page.getByTestId('toggle-archived')).toHaveText('Arquivados (1)');

    await page.getByTestId('toggle-archived').click();
    const archived = page.getByTestId('archived-list').getByTestId(`bankroll-card-${b.id}`);
    await expect(archived).toBeVisible();
    await archived.getByTestId('bankroll-menu').click();
    await menuItem(page, 'Desarquivar').click();
    await expect(toast(page, 'Bankroll desarquivado.')).toBeVisible();
    await expect(page.getByTestId('toggle-archived')).toHaveText('Arquivados (0)');
    await expect(page.getByText('Nenhum bankroll arquivado.')).toBeVisible();
    await expect(card).toBeVisible();
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('duplicar cria "(cópia)" com as mesmas apostas', async ({ page, api }) => {
    const b = await api.bankroll({ name: `Duplicar ${uid()}` });
    await api.bets(b.id, [{ stake: 100, status: 'won' }, { stake: 20 }, { stake: 20 }]);
    await open(page, '/bankrolls', `[data-testid="bankroll-card-${b.id}"]`);
    await page.getByTestId(`bankroll-card-${b.id}`).getByTestId('bankroll-menu').click();
    await menuItem(page, 'Duplicar').click();
    await expect(toast(page, 'Bankroll duplicado.')).toBeVisible();
    const copy = page.locator('[data-testid^="bankroll-card-"]').filter({
      has: page.getByTestId('bankroll-link').getByText(`${b.name} (cópia)`, { exact: true }),
    });
    await expect(copy).toHaveCount(1);
    await expect(copy).toContainText('3 apostas');
    await expect(copy.getByTestId('card-roi')).toHaveText('100,00%');
    await expect(copy.getByTestId('card-pending')).toHaveText('2 apostas em pendente');
    const copyId = Number((await copy.getAttribute('data-testid'))!.replace('bankroll-card-', ''));
    expect(copyId).not.toBe(b.id);
    await api.delete(`/bankrolls/${b.id}`);
    await api.delete(`/bankrolls/${copyId}`);
  });

  test('excluir pede confirmação: cancelar mantém, confirmar apaga', async ({
    page,
    api,
    request,
  }) => {
    const b = await api.bankroll({ name: `Excluir ${uid()}` });
    await api.bet(b.id, { stake: 10 });
    await open(page, '/bankrolls', `[data-testid="bankroll-card-${b.id}"]`);
    const card = page.getByTestId(`bankroll-card-${b.id}`);

    await card.getByTestId('bankroll-menu').click();
    await menuItem(page, 'Excluir').click();
    await expect(dialog(page)).toContainText(
      `"${b.name}" e todas as suas apostas e transações serão apagados. Não dá para desfazer.`,
    );
    await dialog(page).getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(card).toBeVisible();

    await card.getByTestId('bankroll-menu').click();
    await menuItem(page, 'Excluir').click();
    await page.getByTestId('confirm-action').click();
    await expect(toast(page, 'Bankroll excluído.')).toBeVisible();
    await expect(card).toHaveCount(0);
    expect((await request.get(`/api/v1/bankrolls/${b.id}`)).status()).toBe(404);
  });

  test('o card tracejado e o menu "Analyzer" também funcionam', async ({ page, api }) => {
    const b = await api.bankroll({ name: `Atalhos ${uid()}` });
    await open(page, '/bankrolls', `[data-testid="bankroll-card-${b.id}"]`);
    await page.getByTestId('add-bankroll-card').click();
    await expect(dialog(page).getByRole('heading', { name: 'Adicionar bankroll' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);

    await page.getByTestId(`bankroll-card-${b.id}`).getByTestId('bankroll-menu').click();
    await menuItem(page, 'Analyzer').click();
    await expect(page).toHaveURL(new RegExp(`/analyzer/${b.id}$`));
    await api.delete(`/bankrolls/${b.id}`);
  });
});
