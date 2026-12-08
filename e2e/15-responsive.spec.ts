import type { Page } from '@playwright/test';
import { Api, dialog, expect, mainRoutes, open, test, uid } from './fixtures';

/**
 * Checagens responsivas (tag @mobile → também rodam no projeto "mobile").
 * O viewport de 390×844 é fixado aqui, então valem igualmente no projeto desktop.
 */
test.use({ viewport: { width: 390, height: 844 } });

let bankrollId = 0;
let sheetId = 0;
let emptyId = 0;

/** Largura rolável da página menos a largura visível: > 0 significa rolagem horizontal. */
async function overflow(page: Page): Promise<{ extra: number; offenders: string[] }> {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const extra = Math.max(doc.scrollWidth, document.body.scrollWidth) - doc.clientWidth;
    const offenders: string[] = [];
    if (extra > 0) {
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
        const r = el.getBoundingClientRect();
        if (
          r.width > 0 &&
          r.right > doc.clientWidth + 1 &&
          !el.closest('.overflow-x-auto, .overflow-hidden, .sr-only')
        )
          offenders.push(
            `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} → right ${Math.round(r.right)}`,
          );
        if (offenders.length >= 5) break;
      }
    }
    return { extra, offenders };
  });
}
async function expectNoOverflow(page: Page, label: string) {
  const o = await overflow(page);
  expect(o, `rolagem horizontal em ${label}`).toEqual({ extra: 0, offenders: [] });
}

test.describe('Responsivo @mobile', () => {
  test.beforeAll(async ({ request }) => {
    const api = new Api(request);
    const a = await api.firstBankroll('Futebol Valor');
    const b = await api.firstBankroll('NBA & Tênis');
    bankrollId = a.id;
    sheetId = (
      await api.post('/balancesheets', { name: `Mobile ${uid()}`, bankrollIds: [a.id, b.id] })
    ).id;
    emptyId = (await api.bankroll({ name: `Mobile vazio ${uid()}` })).id;
  });
  test.afterAll(async ({ request }) => {
    const api = new Api(request);
    await api.delete(`/balancesheets/${sheetId}`);
    await api.delete(`/bankrolls/${emptyId}`);
  });

  test('o hambúrguer abre a barra lateral em gaveta; navegar fecha', async ({ page }) => {
    await open(page, '/bankrolls', '[data-testid="add-bankroll"]');
    expect(page.viewportSize()).toEqual({ width: 390, height: 844 });
    // no celular a barra lateral fixa some e aparece o botão de menu
    await expect(page.getByTestId('sidebar')).toBeHidden();
    await expect(page.getByTestId('mobile-menu')).toBeVisible();
    await expect(page.getByTestId('mobile-sidebar')).toHaveCount(0);

    await page.getByTestId('mobile-menu').click();
    const drawer = page.getByTestId('mobile-sidebar');
    await expect(drawer).toBeVisible();
    const box = (await drawer.boundingBox())!;
    expect(box.x).toBe(0);
    expect(box.width).toBeLessThanOrEqual(390 * 0.85 + 1);
    expect(Math.round(box.height)).toBe(844);
    for (const id of [
      'nav-bankrolls',
      'nav-optimizer',
      'nav-balancesheets',
      'nav-configuration',
      'nav-risings',
      'nav-calculator',
      'nav-settings',
    ]) {
      await expect(drawer.getByTestId(id)).toBeVisible();
    }
    await expect(drawer.getByText('Gestão', { exact: true })).toBeVisible();

    // escolher um item navega e fecha a gaveta
    await drawer.getByTestId('nav-calculator').click();
    await expect(page).toHaveURL(/\/calculator$/);
    await expect(page.getByTestId('mobile-sidebar')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'Calculadoras' })).toBeVisible();

    // o X fecha sem navegar
    await page.getByTestId('mobile-menu').click();
    await page.getByTestId('mobile-sidebar').getByRole('button', { name: 'Fechar menu' }).click();
    await expect(page.getByTestId('mobile-sidebar')).toHaveCount(0);
    await expect(page).toHaveURL(/\/calculator$/);

    // tocar fora (no fundo escurecido) também fecha
    await page.getByTestId('mobile-menu').click();
    await expect(page.getByTestId('mobile-sidebar')).toBeVisible();
    await page.mouse.click(370, 500);
    await expect(page.getByTestId('mobile-sidebar')).toHaveCount(0);

    // o grupo Configuração expande dentro da gaveta
    await page.getByTestId('mobile-menu').click();
    await page.getByTestId('mobile-sidebar').getByTestId('nav-configuration').click();
    await page.getByTestId('mobile-sidebar').getByTestId('nav-config-tipsters').click();
    await expect(page).toHaveURL(/\/configuration\/tipsters$/);
    await expect(page.getByTestId('mobile-sidebar')).toHaveCount(0);
  });

  for (const route of mainRoutes(0)) {
    test(`sem rolagem horizontal em 390px: ${route.name}`, async ({ page }) => {
      const path = route.path.replace('/0', `/${bankrollId}`);
      await open(page, path, route.ready);
      await page.waitForLoadState('networkidle');
      await expectNoOverflow(page, path);
      // o conteúdo principal cabe na largura da tela
      const main = (await page.locator('main#conteudo').boundingBox())!;
      expect(main.width).toBeLessThanOrEqual(390);
      // e continua sem estouro depois de rolar até o fim
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expectNoOverflow(page, `${path} (fim da página)`);
    });
  }

  test('sem rolagem horizontal nas telas secundárias e com painéis abertos', async ({ page }) => {
    await open(page, `/balancesheets/${sheetId}`, '[data-testid="mixed-warning"]');
    await expectNoOverflow(page, 'detalhe do balanço');
    await page.goto('/nao-existe');
    await expect(page.getByTestId('not-found')).toBeVisible();
    await expectNoOverflow(page, '404');
    await open(page, `/bankroll/${emptyId}`, '[data-testid="bankroll-title"]');
    await expectNoOverflow(page, 'bankroll vazio');
    for (const tab of ['period', 'sport', 'bets']) {
      await open(
        page,
        `/analyzer/${bankrollId}?tab=${tab}`,
        tab === 'bets'
          ? '[data-testid="analyzer-bets"] tbody tr'
          : tab === 'period'
            ? '[data-testid="table-weekday"]'
            : '[data-testid="table-dimension"]',
      );
      await expectNoOverflow(page, `analyzer ${tab}`);
    }

    // formulário de aposta e drawers cabem na tela
    await open(page, `/bankroll/${bankrollId}`, '[data-testid="bet-row"]');
    await page.getByTestId('add-bet').click();
    await expect(page.getByTestId('bet-form')).toBeVisible();
    let box = (await dialog(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    await expect(page.getByTestId('bet-save')).toBeInViewport();
    await page.getByTestId('bet-form').getByRole('radio', { name: 'Sistema' }).click();
    await expect(page.getByTestId('selection-2-odds')).toBeVisible();
    await expectNoOverflow(page, 'formulário de aposta');
    await page.keyboard.press('Escape');
    for (const panel of ['open-stats', 'open-filters', 'open-calendar']) {
      await page.getByTestId(panel).click();
      await expect(dialog(page)).toBeVisible();
      await page.evaluate(() =>
        Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
      );
      box = (await dialog(page).boundingBox())!;
      expect(box.x, panel).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, panel).toBeLessThanOrEqual(390);
      await expectNoOverflow(page, panel);
      await page.keyboard.press('Escape');
      await expect(dialog(page)).toHaveCount(0);
    }
    await open(page, '/calculator', '[data-testid="calc-dutching"]');
    await page.getByTestId('calc-dutching').click();
    await expect(page.getByTestId('calc-result')).toBeVisible();
    await expectNoOverflow(page, 'calculadora');
    await expect(dialog(page).getByTestId('return')).toHaveText('133,33');
  });

  test('ações principais continuam utilizáveis no celular: criar uma aposta', async ({
    page,
    api,
  }) => {
    await open(page, `/bankroll/${emptyId}`, '[data-testid="bankroll-title"]');
    await page.getByTestId('add-bet').click();
    await page.getByTestId('bet-event').fill('Aposta pelo celular');
    await page.getByTestId('bet-odds').fill('2');
    await page.getByTestId('bet-stake').fill('15');
    await page.getByTestId('bet-save').click();
    await expect(
      page.getByTestId('bet-title').filter({ hasText: 'Aposta pelo celular' }),
    ).toBeVisible();
    await expectNoOverflow(page, 'lista com uma aposta');
    // limpa para o teste poder repetir (o projeto mobile roda este arquivo de novo)
    const bets = (await api.get(`/bankrolls/${emptyId}/bets`)).data as { id: number }[];
    for (const b of bets) await api.delete(`/bets/${b.id}`);
  });
});
