import { expect, open, test } from './fixtures';

test.describe('Layout', () => {
  test('a raiz redireciona para Bankrolls e a barra lateral tem as seções e os links', async ({
    page,
  }) => {
    await open(page, '/', '[data-testid="add-bankroll"]');
    await expect(page).toHaveURL(/\/bankrolls$/);
    const sidebar = page.getByTestId('sidebar');
    await expect(sidebar.getByText('Gestão', { exact: true })).toBeVisible();
    await expect(sidebar.getByText('Ferramentas', { exact: true })).toBeVisible();
    for (const id of [
      'nav-bankrolls',
      'nav-optimizer',
      'nav-balancesheets',
      'nav-configuration',
      'nav-risings',
      'nav-calculator',
      'nav-settings',
    ]) {
      await expect(sidebar.getByTestId(id)).toBeVisible();
    }
    await expect(sidebar.getByTestId('nav-bankrolls')).toHaveAttribute('aria-current', 'page');
  });

  test('o grupo Configuração expande os 7 cadastros e navega', async ({ page }) => {
    await open(page, '/bankrolls', '[data-testid="add-bankroll"]');
    const sidebar = page.getByTestId('sidebar');
    await expect(sidebar.getByTestId('nav-config-sports')).toHaveCount(0);
    await sidebar.getByTestId('nav-configuration').click();
    for (const kind of [
      'bookmakers',
      'tipsters',
      'categories',
      'competitions',
      'bet-types',
      'sports',
      'methods',
    ]) {
      await expect(sidebar.getByTestId(`nav-config-${kind}`)).toBeVisible();
    }
    await sidebar.getByTestId('nav-config-sports').click();
    await expect(page).toHaveURL(/\/configuration\/sports$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Esportes' })).toBeVisible();
  });

  test('cada link da barra lateral abre a tela certa', async ({ page }) => {
    await open(page, '/bankrolls', '[data-testid="add-bankroll"]');
    const cases: [string, RegExp, string][] = [
      ['nav-optimizer', /\/optimizer$/, 'Optimizer'],
      ['nav-balancesheets', /\/balancesheets$/, 'Balanços'],
      ['nav-risings', /\/risings$/, 'Valores progressivos'],
      ['nav-calculator', /\/calculator$/, 'Calculadoras'],
      ['nav-settings', /\/settings$/, 'Configurações'],
      ['nav-bankrolls', /\/bankrolls$/, 'Bankrolls'],
    ];
    for (const [id, url, title] of cases) {
      await page.getByTestId('sidebar').getByTestId(id).click();
      await expect(page).toHaveURL(url);
      await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
    }
  });

  test('recolher a barra lateral persiste após recarregar', async ({ page }) => {
    await open(page, '/bankrolls', '[data-testid="add-bankroll"]');
    const sidebar = page.getByTestId('sidebar');
    const width = async () => Math.round((await sidebar.boundingBox())!.width);
    await expect.poll(width).toBe(232);
    await page.getByTestId('sidebar-toggle').click();
    await expect.poll(width).toBe(64);
    await expect(page.getByTestId('sidebar-toggle')).toHaveAccessibleName('Expandir menu');
    expect(await page.evaluate(() => localStorage.getItem('sf-sidebar'))).toBe('collapsed');

    await page.reload();
    await expect(page.getByTestId('add-bankroll')).toBeVisible();
    await expect.poll(width).toBe(64);
    // recolhida, os links continuam acessíveis pelo nome
    await expect(sidebar.getByRole('link', { name: 'Calculadoras' })).toBeVisible();

    await page.getByTestId('sidebar-toggle').click();
    await expect.poll(width).toBe(232);
    await page.reload();
    await expect.poll(width).toBe(232);
  });

  test('o bankroll visitado fica fixado na barra lateral, com o Analyzer logo abaixo', async ({
    page,
    api,
  }) => {
    const b = await api.bankroll({ name: `Fixado ${Date.now()}` });
    await open(page, '/bankrolls', '[data-testid="add-bankroll"]');
    const sidebar = page.getByTestId('sidebar');
    await expect(sidebar.getByTestId('nav-pinned')).toHaveCount(0);
    await expect(sidebar.getByTestId('nav-analyzer')).toHaveCount(0);

    await open(page, `/bankroll/${b.id}`, '[data-testid="bankroll-title"]');
    await expect(sidebar.getByTestId('nav-pinned')).toHaveText(b.name);
    await expect(sidebar.getByTestId('nav-pinned')).toHaveAttribute('aria-current', 'page');
    // ordem: Bankrolls → fixado → Analyzer → Optimizer
    const order = await sidebar
      .locator('a[data-testid]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    expect(order.slice(0, 4)).toEqual([
      'nav-bankrolls',
      'nav-pinned',
      'nav-analyzer',
      'nav-optimizer',
    ]);

    // continua fixado em outras telas e depois de recarregar
    await sidebar.getByTestId('nav-calculator').click();
    await expect(sidebar.getByTestId('nav-pinned')).toHaveText(b.name);
    await page.reload();
    await expect(sidebar.getByTestId('nav-pinned')).toHaveText(b.name);

    await sidebar.getByTestId('nav-analyzer').click();
    await expect(page).toHaveURL(new RegExp(`/analyzer/${b.id}$`));
    await expect(page.getByTestId('analyzer-source')).toContainText(b.name);

    // excluir o bankroll fixado (pelo próprio detalhe) tira o atalho da barra, sem pedir ao
    // servidor um id que não existe mais (a fixture de console falharia com um 404)
    await sidebar.getByTestId('nav-pinned').click();
    await page.getByTestId('menu-tools').click();
    await page.getByRole('menuitem', { name: 'Excluir bankroll' }).click();
    await page.getByTestId('confirm-action').click();
    await expect(page).toHaveURL(/\/bankrolls$/);
    await expect(page.getByTestId('toast-success')).toHaveText(/Bankroll excluído\./);
    await expect(sidebar.getByTestId('nav-pinned')).toHaveCount(0);
    await expect(sidebar.getByTestId('nav-analyzer')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('add-bankroll')).toBeVisible();
    await expect(sidebar.getByTestId('nav-pinned')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('sf-pinned'))).toBeNull();
  });

  test('um id fixado que não existe mais é descartado em silêncio', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('sf-pinned', '987654'));
    await open(page, '/calculator', '[data-testid="calc-dutching"]');
    await expect(page.getByTestId('sidebar').getByTestId('nav-pinned')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('sf-pinned'))).toBeNull();
  });

  test('rota desconhecida mostra a página 404 com volta para Bankrolls', async ({ page }) => {
    await page.goto('/rota/que-nao-existe');
    await expect(page.getByTestId('not-found')).toBeVisible();
    await expect(page.getByText('Página não encontrada')).toBeVisible();
    await page.getByRole('link', { name: 'Ir para Bankrolls' }).click();
    await expect(page).toHaveURL(/\/bankrolls$/);
  });

  test('cadastro desconhecido em /configuration/:kind também cai no 404', async ({ page }) => {
    await page.goto('/configuration/nada');
    await expect(page.getByTestId('not-found')).toBeVisible();
  });

  test('link "Pular para o conteúdo" é o primeiro foco e aponta para o conteúdo', async ({
    page,
  }) => {
    await open(page, '/bankrolls', '[data-testid="add-bankroll"]');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Pular para o conteúdo' });
    await expect(skip).toBeFocused();
    await expect(skip).toHaveAttribute('href', '#conteudo');
    await expect(page.locator('main#conteudo')).toBeVisible();
  });
});
