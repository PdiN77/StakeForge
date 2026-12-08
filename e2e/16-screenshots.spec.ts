import { existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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
 * Gera docs/screenshots/*.png: todas as telas principais e os estados-chave, nos dois temas,
 * em 1440 px (página inteira) e as telas principais em 390 px.
 * Nome: <tela>-<tema>-<largura>.png, ex.: bankroll-detail-dark-1440.png.
 * (O estado vazio da lista de bankrolls é capturado em 99-data.spec.ts, depois de apagar tudo.)
 */
const OUT = process.env.E2E_SCREENSHOTS_DIR
  ? resolve(process.env.E2E_SCREENSHOTS_DIR)
  : resolve(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'screenshots');
const THEMES = ['dark', 'light'] as const;

let bankrollId = 0;
let emptyId = 0;
let sheetId = 0;

async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)));
  });
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
  await expect(page.locator('[data-testid^="toast-"]')).toHaveCount(0);
}
async function shot(page: Page, name: string, fullPage = true) {
  await settle(page);
  const path = resolve(OUT, `${name}.png`);
  await page.screenshot({ path, fullPage, animations: 'disabled' });
  expect(existsSync(path), path).toBe(true);
  expect(statSync(path).size, `${name}.png não pode ser vazio`).toBeGreaterThan(5_000);
}

test.describe('Screenshots', () => {
  test.describe.configure({ timeout: 180_000 });

  test.beforeAll(async ({ request }) => {
    mkdirSync(OUT, { recursive: true });
    const api = new Api(request);
    const a = await api.firstBankroll('Futebol Valor');
    const b = await api.firstBankroll('NBA & Tênis');
    bankrollId = a.id;
    emptyId = (await api.bankroll({ name: 'Bankroll novo' })).id;
    sheetId = (
      await api.post('/balancesheets', {
        name: `Visão geral ${uid()}`,
        bankrollIds: [a.id, b.id],
        baseCurrency: 'BRL',
        rates: { EUR: 6 },
      })
    ).id;
  });
  test.afterAll(async ({ request }) => {
    const api = new Api(request);
    await api.settings(BASE_SETTINGS);
    await api.delete(`/bankrolls/${emptyId}`);
    await api.delete(`/balancesheets/${sheetId}`);
  });

  for (const theme of THEMES) {
    test(`telas principais em 1440 px (${theme})`, async ({ page, api }) => {
      await api.settings({ theme });
      await page.setViewportSize({ width: 1440, height: 900 });
      for (const route of mainRoutes(0)) {
        await open(page, route.path.replace('/0', `/${bankrollId}`), route.ready);
        if (route.name === 'bankroll-detail')
          await expect(
            page.getByTestId('equity-chart').locator('path.recharts-area-curve'),
          ).toHaveCount(1);
        if (route.name === 'analyzer') await expect(page.getByTestId('table-ev')).toBeVisible();
        await shot(page, `${route.name}-${theme}-1440`);
      }
      // telas secundárias
      await open(page, `/balancesheets/${sheetId}`, '[data-testid="consolidated"]');
      await expect(
        page.getByTestId('consolidated').locator('path.recharts-area-curve'),
      ).toHaveCount(1);
      await shot(page, `balancesheet-detail-${theme}-1440`);
      await open(page, `/analyzer/${bankrollId}?tab=period`, '[data-testid="table-weekday"]');
      await shot(page, `analyzer-period-${theme}-1440`);
      await open(page, `/analyzer/${bankrollId}?tab=sport`, '[data-testid="table-dimension"]');
      await shot(page, `analyzer-sport-${theme}-1440`);
      await open(
        page,
        `/analyzer/${bankrollId}?tab=bets`,
        '[data-testid="analyzer-bets"] tbody tr',
      );
      await shot(page, `analyzer-bets-${theme}-1440`);
      await open(page, '/optimizer', '[data-testid="source-random"]');
      await page.getByTestId('source-random').click();
      await page.getByTestId('preset-martingale').click();
      await page.getByTestId('opt-seed').fill('2026');
      await page.getByTestId('opt-run').click();
      await expect(page.getByTestId('opt-chart').locator('path.recharts-line-curve')).toHaveCount(
        2,
      );
      await shot(page, `optimizer-results-${theme}-1440`);
      await open(page, '/configuration/sports', '[data-testid="lookup-table"]');
      await shot(page, `configuration-sports-${theme}-1440`);
    });

    test(`estados-chave em 1440 px (${theme})`, async ({ page, api }) => {
      await api.settings({ theme });
      await page.setViewportSize({ width: 1440, height: 900 });
      await open(page, `/bankroll/${bankrollId}`, '[data-testid="bet-row"]');

      // modal de aposta (simples, com detalhes) e de sistema
      await page.getByTestId('add-bet').click();
      await page.getByTestId('bet-event').fill('Flamengo x Grêmio — Mais de 2,5 gols');
      await page.getByTestId('bet-odds').fill('1,95');
      await page.getByTestId('bet-stake').fill('200');
      await page.getByTestId('toggle-details').click();
      await page.getByTestId('bet-probability').fill('56');
      await expect(page.getByTestId('potential-return')).toHaveValue('R$ 390,00');
      await shot(page, `bet-modal-${theme}-1440`, false);
      const betForm = page.getByTestId('bet-form');
      for (const [i, o] of ['2,10', '1,65'].entries()) {
        await page.getByTestId('add-selection').click();
        await page.getByTestId(`selection-${i + 1}-odds`).fill(o);
      }
      await betForm.getByRole('radio', { name: 'Sistema', exact: true }).click();
      await betForm.getByRole('button', { name: '2/3', exact: true }).click();
      await page.getByTestId('system-stake-2/3').fill('10');
      await page.getByTestId('system-stake-2/3').scrollIntoViewIfNeeded();
      await shot(page, `bet-modal-system-${theme}-1440`, false);
      await page.keyboard.press('Escape');
      await expect(dialog(page)).toHaveCount(0);

      // drawers
      await page.getByTestId('open-stats').click();
      await expect(page.getByTestId('stats-list')).toBeVisible();
      await shot(page, `stats-drawer-${theme}-1440`, false);
      await page.keyboard.press('Escape');
      await page.getByTestId('open-filters').click();
      await page.getByTestId('filter-status').selectOption('won');
      await page.getByTestId('filter-oddsMin').fill('1,8');
      await shot(page, `filters-drawer-${theme}-1440`, false);
      await page.getByTestId('filters-apply').click();
      await expect(page.getByTestId('active-filters')).toBeVisible();
      await expect(page.getByTestId('filter-count')).toHaveText('2');
      await shot(page, `bankroll-detail-filtered-${theme}-1440`, false);
      await page.getByTestId('clear-filters').click();
      await page.getByTestId('open-calendar').click();
      await page.getByTestId('cal-prev').click(); // mês anterior: completo
      await expect(page.getByTestId('cal-bets')).not.toHaveText('—');
      await expect(page.getByTestId('cal-grid').locator('button:enabled').first()).toBeVisible();
      await shot(page, `calendar-drawer-${theme}-1440`, false);
      await page.keyboard.press('Escape');

      // seleção em massa, transações e importação
      await startSelection(page);
      for (const i of [0, 1, 2]) await page.getByTestId('bet-select').nth(i).check();
      await expect(page.getByTestId('bulk-count')).toHaveText('3 selecionadas');
      await shot(page, `bulk-selection-${theme}-1440`, false);
      await page.getByTestId('toggle-select').click();
      await page.getByTestId('menu-bankroll').click();
      await shot(page, `bankroll-menu-${theme}-1440`, false);
      await page.getByRole('menuitem', { name: 'Depósito / Retirada' }).click();
      await expect(page.getByTestId('tx-list')).toBeVisible();
      await shot(page, `transactions-modal-${theme}-1440`, false);
      await page.keyboard.press('Escape');

      // calculadoras em drawer
      await open(page, '/calculator', '[data-testid="calc-dutching"]');
      await page.getByTestId('calc-kelly').click();
      await expect(dialog(page).getByTestId('stake')).toHaveText('50,00');
      await shot(page, `calculator-kelly-drawer-${theme}-1440`, false);
      await page.keyboard.press('Escape');
      await page.getByTestId('calc-dutching').click();
      await expect(dialog(page).getByTestId('return')).toHaveText('133,33');
      await shot(page, `calculator-dutching-drawer-${theme}-1440`, false);
      await page.keyboard.press('Escape');

      // exemplo de progressão
      await page.route(
        '**/api/v1/risings',
        (route) => route.fulfill({ json: { data: [], total: 0 } }),
        { times: 1 },
      );
      await open(page, '/risings', '[data-testid="rising-example"]');
      await page.getByTestId('rising-example').click();
      await expect(dialog(page).getByTestId('rising-steps')).toBeVisible();
      await shot(page, `rising-example-drawer-${theme}-1440`, false);
      await page.keyboard.press('Escape');

      // estado vazio e 404
      await open(page, `/bankroll/${emptyId}`, '[data-testid="bankroll-title"]');
      await expect(page.getByText('Nenhuma aposta ainda')).toBeVisible();
      await shot(page, `empty-state-bankroll-${theme}-1440`);
      await open(page, '/analyzer', '[data-testid="analyzer-select"]');
      await shot(page, `empty-state-analyzer-${theme}-1440`);
      await page.goto('/pagina-que-nao-existe');
      await expect(page.getByTestId('not-found')).toBeVisible();
      await shot(page, `not-found-${theme}-1440`);
    });

    test(`telas principais em 390 px (${theme})`, async ({ page, api }) => {
      await api.settings({ theme });
      await page.setViewportSize({ width: 390, height: 844 });
      for (const route of mainRoutes(0)) {
        await open(page, route.path.replace('/0', `/${bankrollId}`), route.ready);
        await shot(page, `${route.name}-${theme}-390`);
      }
      // menu em gaveta e formulário de aposta no celular
      await open(page, '/bankrolls', '[data-testid="add-bankroll"]');
      await page.getByTestId('mobile-menu').click();
      await expect(page.getByTestId('mobile-sidebar')).toBeVisible();
      await shot(page, `mobile-menu-${theme}-390`, false);
      await page.getByTestId('mobile-sidebar').getByRole('button', { name: 'Fechar menu' }).click();
      await open(page, `/bankroll/${bankrollId}`, '[data-testid="bet-row"]');
      await page.getByTestId('add-bet').click();
      await expect(page.getByTestId('bet-form')).toBeVisible();
      await shot(page, `bet-modal-${theme}-390`, false);
    });
  }
});
