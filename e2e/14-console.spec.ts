import { Api, expect, mainRoutes, open, test, uid } from './fixtures';

/**
 * Nenhum erro de console nem exceção em nenhuma tela principal.
 * A checagem em si é a fixture automática `consoleGuard` (fixtures.ts), que vale para TODOS os
 * testes da suíte; aqui cada rota é aberta do zero, espera a rede aquietar e passa por uma
 * interação básica, e o teste confirma explicitamente que nada foi registrado.
 */
let bankrollId = 0;
let sheetId = 0;

test.describe('Sem erros de console', () => {
  test.beforeAll(async ({ request }) => {
    const api = new Api(request);
    const a = await api.firstBankroll('Futebol Valor');
    const b = await api.firstBankroll('NBA & Tênis');
    bankrollId = a.id;
    sheetId = (
      await api.post('/balancesheets', {
        name: `Console ${uid()}`,
        bankrollIds: [a.id, b.id],
        baseCurrency: 'BRL',
        rates: { EUR: 6 },
      })
    ).id;
  });
  test.afterAll(async ({ request }) => {
    await new Api(request).delete(`/balancesheets/${sheetId}`);
  });

  for (const route of mainRoutes(0)) {
    test(`${route.name}`, async ({ page, consoleGuard }) => {
      const failed: string[] = [];
      page.on('requestfailed', (r) =>
        failed.push(`${r.method()} ${r.url()} ${r.failure()?.errorText}`),
      );
      page.on('response', (r) => {
        if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`);
      });
      await open(page, route.path.replace('/0', `/${bankrollId}`), route.ready);
      await page.waitForLoadState('networkidle');
      // recarregar e voltar/avançar também não geram erro
      await page.reload();
      await expect(page.locator(route.ready).first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(consoleGuard.errors, 'console.error / pageerror').toEqual([]);
      expect(failed, 'requisições com falha ou status >= 400').toEqual([]);
    });
  }

  test('rotas secundárias: detalhe do balanço, analyzer do balanço, analyzer vazio, 404 e todos os cadastros', async ({
    page,
    consoleGuard,
  }) => {
    const paths: [string, string][] = [
      [`/balancesheets/${sheetId}`, '[data-testid="consolidated"]'],
      [`/analyzer?sheet=${sheetId}`, '[data-testid="table-status"]'],
      [`/analyzer/${bankrollId}?tab=period`, '[data-testid="table-weekday"]'],
      [`/analyzer/${bankrollId}?tab=bets`, '[data-testid="analyzer-bets"] tbody tr'],
      ['/analyzer', '[data-testid="analyzer-select"]'],
      ['/pagina-que-nao-existe', '[data-testid="not-found"]'],
      [`/bankroll/${bankrollId}?status=pending&page=1`, '[data-testid="bet-row"]'],
      [`/bankroll/${bankrollId}?page=3`, '[data-testid="bet-row"]'],
      ...['sports', 'competitions', 'tipsters', 'categories', 'bet-types', 'methods'].map(
        (k): [string, string] => [`/configuration/${k}`, '[data-testid="add-lookup"]'],
      ),
    ];
    for (const [path, ready] of paths) {
      await open(page, path, ready);
      await page.waitForLoadState('networkidle');
      expect(consoleGuard.errors, path).toEqual([]);
    }
  });

  test('navegação pelo app inteiro em uma única sessão (SPA) sem erros', async ({
    page,
    consoleGuard,
  }) => {
    await open(page, '/bankrolls', '[data-testid="add-bankroll"]');
    const sidebar = page.getByTestId('sidebar');
    await page.getByTestId(`bankroll-card-${bankrollId}`).getByTestId('bankroll-link').click();
    await expect(page.getByTestId('bet-row').first()).toBeVisible();
    for (const panel of ['open-stats', 'open-filters', 'open-calendar']) {
      await page.getByTestId(panel).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    await page.getByTestId('add-bet').click();
    await expect(page.getByTestId('bet-form')).toBeVisible();
    await page.keyboard.press('Escape');
    await sidebar.getByTestId('nav-analyzer').click();
    await expect(page.getByTestId('table-status')).toBeVisible();
    for (const tab of [
      'period',
      'sport',
      'competition',
      'tipster',
      'bookmaker',
      'category',
      'betType',
      'market',
      'bets',
      'all',
    ]) {
      await page.getByTestId(`tab-${tab}`).click();
      await expect(page.getByTestId(`tab-${tab}`)).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
    }
    await sidebar.getByTestId('nav-optimizer').click();
    await page.getByTestId('source-random').click();
    await page.getByTestId('opt-run').click();
    await expect(page.getByTestId('opt-results')).toBeVisible();
    await sidebar.getByTestId('nav-balancesheets').click();
    await page.locator(`[data-testid="sheet-card-${sheetId}"]`).getByTestId('sheet-link').click();
    await expect(page.getByTestId('consolidated')).toBeVisible();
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
      await sidebar.getByTestId(`nav-config-${kind}`).click();
      await expect(page.getByTestId('lookup-table')).toBeVisible();
    }
    await sidebar.getByTestId('nav-risings').click();
    await expect(page.getByTestId('add-rising')).toBeVisible();
    await sidebar.getByTestId('nav-calculator').click();
    await page.getByTestId('calc-kelly').click();
    await expect(page.getByTestId('calc-result')).toBeVisible();
    await page.keyboard.press('Escape');
    await sidebar.getByTestId('nav-settings').click();
    await expect(page.getByTestId('set-language')).toBeVisible();
    await page.goBack();
    await page.goBack();
    await page.goForward();
    await page.waitForLoadState('networkidle');
    expect(consoleGuard.errors).toEqual([]);
  });
});
