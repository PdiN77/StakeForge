import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import {
  Api,
  BASE_SETTINGS,
  dialog,
  expect,
  mainRoutes,
  open,
  test,
  uid,
  startSelection,
} from './fixtures';

/**
 * axe em todas as telas principais, nos dois temas. Falha com qualquer violação "serious" ou
 * "critical" (contraste, rótulos, nomes acessíveis, ARIA inválido…). Nenhuma regra é desligada.
 */
async function audit(page: Page, label: string) {
  // espera as animações de entrada (fade/slide) terminarem para medir o contraste final
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
  );
  const results = await new AxeBuilder({ page }).analyze();
  const bad = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const report = bad.map((v) => ({
    rule: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes
      .slice(0, 6)
      .map(
        (n) =>
          `${n.target.join(' ')} :: ${(n.failureSummary ?? '').replace(/\s+/g, ' ').slice(0, 260)}`,
      ),
  }));
  expect(report, `violações de acessibilidade (serious/critical) em ${label}`).toEqual([]);
}

let bankrollId = 0;
let emptyId = 0;
let sheetId = 0;
let mixedSheetId = 0;
let risingId = 0;
let keyId = 0;

test.describe('Acessibilidade (axe)', () => {
  test.beforeAll(async ({ request }) => {
    const api = new Api(request);
    const a = await api.firstBankroll('Futebol Valor');
    const b = await api.firstBankroll('NBA & Tênis');
    bankrollId = a.id;
    emptyId = (await api.bankroll({ name: `A11y vazio ${uid()}` })).id;
    sheetId = (
      await api.post('/balancesheets', {
        name: `A11y consolidado ${uid()}`,
        bankrollIds: [a.id, b.id],
        baseCurrency: 'BRL',
        rates: { EUR: 6 },
      })
    ).id;
    mixedSheetId = (
      await api.post('/balancesheets', { name: `A11y misto ${uid()}`, bankrollIds: [a.id, b.id] })
    ).id;
    // estados que mudam cores: progressão perdida (passos inalcançáveis) e chave de API revogada
    risingId = (
      await api.post('/risings', {
        name: `A11y perdida ${uid()}`,
        initialStake: 100,
        steps: [{ odds: 2, status: 'won' }, { odds: 2, status: 'lost' }, { odds: 2 }],
      })
    ).id;
    keyId = (await api.post('/api-keys', { name: `A11y revogada ${uid()}`, scopes: ['read'] })).id;
    await api.delete(`/api-keys/${keyId}`);
  });
  test.afterAll(async ({ request }) => {
    const api = new Api(request);
    await api.settings(BASE_SETTINGS);
    await api.delete(`/bankrolls/${emptyId}`);
    await api.delete(`/balancesheets/${sheetId}`);
    await api.delete(`/balancesheets/${mixedSheetId}`);
    await api.delete(`/risings/${risingId}`);
  });

  for (const theme of ['dark', 'light'] as const) {
    test.describe(`tema ${theme}`, () => {
      test.beforeEach(async ({ api }) => {
        await api.settings({ theme });
      });

      for (const route of mainRoutes(0)) {
        test(`${route.name}`, async ({ page }) => {
          const path = route.path.replace('/0', `/${bankrollId}`);
          await open(page, path, route.ready);
          await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^(?!.*dark)/);
          await audit(page, `${path} (${theme})`);
        });
      }

      test('balanço consolidado e com moedas misturadas', async ({ page }) => {
        await open(page, `/balancesheets/${sheetId}`, '[data-testid="consolidated"]');
        await audit(page, `balanço consolidado (${theme})`);
        await open(page, `/balancesheets/${mixedSheetId}`, '[data-testid="mixed-warning"]');
        await audit(page, `balanço misto (${theme})`);
      });

      test('página 404 e estados vazios', async ({ page }) => {
        await page.goto('/nao-existe');
        await expect(page.getByTestId('not-found')).toBeVisible();
        await audit(page, `404 (${theme})`);
        await open(page, `/bankroll/${emptyId}`, '[data-testid="bankroll-title"]');
        await expect(page.getByText('Nenhuma aposta ainda')).toBeVisible();
        await audit(page, `bankroll vazio (${theme})`);
        await open(page, '/analyzer', '[data-testid="analyzer-select"]');
        await audit(page, `analyzer sem fonte (${theme})`);
      });

      test('formulário de aposta (simples, múltipla e sistema, com erros de validação)', async ({
        page,
      }) => {
        await open(page, `/bankroll/${emptyId}`, '[data-testid="bankroll-title"]');
        await page.getByTestId('add-bet').click();
        await page.getByTestId('toggle-details').click();
        await page.getByTestId('toggle-options').click();
        await audit(page, `aposta simples (${theme})`);
        await page.getByTestId('bet-save').click(); // mensagens de erro visíveis
        await expect(page.getByTestId('bet-form').getByRole('alert').first()).toBeVisible();
        await audit(page, `aposta com erros (${theme})`);
        await page.getByTestId('add-selection').click();
        await page.getByTestId('add-selection').click();
        const betForm = page.getByTestId('bet-form');
        await betForm.getByRole('radio', { name: 'Sistema', exact: true }).click();
        for (const [i, o] of ['2', '3', '4'].entries()) {
          if (!(await page.getByTestId(`selection-${i}`).isVisible()))
            await betForm.getByRole('button', { name: `Seleção ${i + 1}`, exact: true }).click();
          await page.getByTestId(`selection-${i}-odds`).fill(o);
        }
        await betForm.getByRole('button', { name: '2/3', exact: true }).click();
        await page.getByTestId('system-stake-2/3').fill('10');
        await audit(page, `aposta de sistema (${theme})`);
      });

      test('painéis do bankroll: estatísticas, filtros e calendário', async ({ page }) => {
        await open(page, `/bankroll/${bankrollId}?status=won`, '[data-testid="bet-row"]');
        await audit(page, `detalhe filtrado (${theme})`);
        for (const [button, title] of [
          ['open-stats', 'Estatísticas'],
          ['open-filters', 'Filtros'],
          ['open-calendar', 'Calendário'],
        ] as const) {
          await page.getByTestId(button).click();
          await expect(dialog(page).getByRole('heading', { name: title })).toBeVisible();
          if (button === 'open-stats') await expect(page.getByTestId('stats-list')).toBeVisible();
          if (button === 'open-calendar')
            await expect(page.getByTestId('cal-bets')).not.toHaveText('—');
          await audit(page, `${title} (${theme})`);
          await page.keyboard.press('Escape');
          await expect(dialog(page)).toHaveCount(0);
        }
      });

      test('menus do bankroll: transações, importação e seleção em massa', async ({ page }) => {
        await open(page, `/bankroll/${bankrollId}?status=won`, '[data-testid="bet-row"]');
        for (const item of [
          'Depósito / Retirada',
          'Formulário padrão',
          'Personalizar a exibição',
        ]) {
          await page.getByTestId('menu-bankroll').click();
          await audit(page, `menu Bankroll aberto (${theme})`);
          await page.getByRole('menuitem', { name: item }).click();
          await expect(dialog(page)).toBeVisible();
          if (item === 'Depósito / Retirada')
            await expect(page.getByTestId('tx-list')).toBeVisible();
          await audit(page, `${item} (${theme})`);
          await page.keyboard.press('Escape');
          await expect(dialog(page)).toHaveCount(0);
        }
        await page.getByTestId('menu-tools').click();
        await page.getByRole('menuitem', { name: 'Importar apostas' }).click();
        await audit(page, `importar (${theme})`);
        await page.keyboard.press('Escape');
        await startSelection(page);
        await page.getByTestId('bulk-all').click();
        await audit(page, `seleção em massa (${theme})`);
        await page.getByTestId('bulk-edit').click();
        await audit(page, `edição em massa (${theme})`);
      });

      test('analyzer (período, dimensão e apostas), optimizer com resultado, calculadora e formulários', async ({
        page,
      }) => {
        for (const [tab, readySel] of [
          ['period', '[data-testid="table-weekday"]'],
          ['sport', '[data-testid="table-dimension"]'],
          ['bets', '[data-testid="analyzer-bets"] tbody tr'],
        ]) {
          await open(page, `/analyzer/${bankrollId}?tab=${tab}`, readySel);
          await audit(page, `analyzer ${tab} (${theme})`);
        }
        await open(page, '/optimizer', '[data-testid="source-random"]');
        await page.getByTestId('source-random').click();
        await page.getByTestId('opt-seed').fill('3');
        await page.getByTestId('opt-run').click();
        await expect(page.getByTestId('opt-results')).toBeVisible();
        await audit(page, `optimizer com resultado (${theme})`);
        await page.getByTestId('preset-kelly').click();
        await page.getByTestId('source-bankroll').click();
        await audit(page, `optimizer kelly/bankroll (${theme})`);

        await open(page, '/calculator', '[data-testid="calc-dutching"]');
        for (const id of ['dutching', 'implied', 'payout', 'kelly']) {
          await page.getByTestId(`calc-${id}`).click();
          await expect(page.getByTestId('calc-result')).toBeVisible();
          await audit(page, `calculadora ${id} (${theme})`);
          await page.keyboard.press('Escape');
          await expect(dialog(page)).toHaveCount(0);
        }
        await page.route(
          '**/api/v1/risings',
          (route) => route.fulfill({ json: { data: [], total: 0 } }),
          { times: 1 },
        );
        await open(page, '/risings', '[data-testid="rising-example"]');
        await page.getByTestId('rising-example').click();
        await audit(page, `exemplo de progressão (${theme})`);
        await page.keyboard.press('Escape');
        await page.getByTestId('add-rising').click();
        await audit(page, `nova progressão (${theme})`);
        await page.keyboard.press('Escape');

        await open(page, '/bankrolls', '[data-testid="add-bankroll"]');
        await page.getByTestId('add-bankroll').click();
        await page.getByTestId('bankroll-save').click();
        await audit(page, `novo bankroll com erro (${theme})`);
        await page.keyboard.press('Escape');
        await open(page, '/balancesheets', '[data-testid="add-sheet"]');
        await page.getByTestId('add-sheet').click();
        await audit(page, `novo balanço (${theme})`);
        await page.keyboard.press('Escape');
        await open(page, '/configuration/competitions', '[data-testid="add-lookup"]');
        await page.getByTestId('add-lookup').click();
        await audit(page, `nova competição (${theme})`);
        await page.keyboard.press('Escape');
        await open(page, '/settings', '[data-testid="set-language"]');
        await page.getByTestId('add-webhook').click();
        await audit(page, `novo webhook (${theme})`);
        await page.keyboard.press('Escape');
        await page.getByTestId('wipe').click();
        await page.getByTestId('confirm-action').click();
        await expect(page.getByTestId('confirm-type')).toBeVisible();
        await audit(page, `confirmação de apagar tudo (${theme})`);
      });
    });
  }
});
