import type { Page } from '@playwright/test';
import { expect, open, test, uid } from './fixtures';

const endpoint = '/api/v1/optimizer/simulate';

const simulate = (page: Page, testId = 'opt-run') =>
  Promise.all([
    page.waitForResponse((r) => r.url().endsWith(endpoint) && r.request().method() === 'POST'),
    page.getByTestId(testId).click(),
  ]).then(([response]) => response);

test.describe('Optimizer', () => {
  test('fonte aleatória: defaults da referência, escolha do modo e resultado único', async ({
    page,
  }) => {
    await open(page, '/optimizer', '[data-testid="source-random"]');
    await expect(page.getByTestId('opt-results')).toHaveCount(0);
    await expect(page.getByTestId('opt-run')).toHaveCount(0);
    await expect(page.getByTestId('preset-flat')).toHaveCount(0);
    await page.getByTestId('source-random').click();
    const params = [
      ['opt-initial', '100'],
      ['opt-bets', '500'],
      ['opt-winrate', '70'],
      ['opt-odds', '1,1'],
      ['opt-max-odds', '2,5'],
      ['opt-currency', 'USD'],
    ];
    for (const [id, value] of params) await expect(page.getByTestId(id!)).toHaveValue(value!);
    await expect(page.getByTestId('opt-run')).toHaveCount(0);

    await page.getByTestId('mode-simple').click();
    await expect(page.getByLabel('Valor único para cada aposta')).toHaveValue('10');
    await page.getByTestId('opt-bets').fill('4');
    await page.getByTestId('opt-odds').fill('2');
    await page.getByTestId('opt-max-odds').fill('2');
    await page.getByTestId('opt-winrate').fill('100');
    expect((await simulate(page)).ok()).toBeTruthy();
    const results = page.getByTestId('opt-results');
    await expect(results.getByRole('columnheader', { name: 'Otimizado' })).toBeVisible();
    await expect(results.getByRole('columnheader', { name: 'Inicial' })).toHaveCount(0);
    await expect(results.getByRole('row', { name: 'Capital US$ 140,00' })).toBeVisible();
    await expect(results.getByRole('row', { name: 'Valor em jogo US$ 40,00' })).toBeVisible();
    await expect(results.locator('.recharts-line-curve')).toHaveCount(1);
    await page.getByTestId('mode-intermediate').click();
    await expect(results).toBeVisible();
  });

  test('exemplos configuram e executam sem clicar em Gerar', async ({ page }) => {
    await open(page, '/optimizer', '[data-testid="source-random"]');
    const martingale = await simulate(page, 'preset-martingale');
    expect(martingale.request().postDataJSON()).toMatchObject({
      initialBankroll: 1000,
      source: { kind: 'random', bets: 200, winRate: 0.6, odds: 2, maxOdds: 2.2 },
      stakeMode: 'fixed',
      baseStake: 10,
      resetOnWin: true,
      onWin: null,
      onLoss: { op: 'mul', value: 2, base: 'last' },
    });
    await expect(page.getByTestId('onWin-value')).toBeDisabled();
    await expect(page.getByTestId('onLoss-mul')).toHaveAttribute('aria-pressed', 'true');
    const alembert = await simulate(page, 'preset-dalembert');
    expect(alembert.request().postDataJSON()).toMatchObject({
      baseStake: 10,
      onWin: { op: 'sub', value: 10 },
      onLoss: { op: 'add', value: 10 },
    });
    const custom = await simulate(page, 'preset-custom');
    expect(custom.request().postDataJSON()).toMatchObject({
      stakeMode: 'percent',
      baseStake: 5,
      resetOnWin: true,
      onLoss: { op: 'add', value: 1 },
    });
    await expect(page.getByTestId('opt-percent')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('onLoss-div')).toHaveCount(0);
    await expect(page.getByTestId('opt-results')).toBeVisible();
  });

  test('Bankroll: histórico em ordem cronológica e resultados original/otimizado', async ({
    page,
    api,
  }) => {
    const b = await api.bankroll({ name: 'Optimizer ' + uid(), initialBankroll: 500 });
    await api.bets(b.id, [
      {
        event: 'Segunda (ganha)',
        stake: 40,
        odds: 2,
        status: 'won',
        placedAt: '2026-01-02T15:00:00Z',
      },
      {
        event: 'Primeira (perdida)',
        stake: 20,
        odds: 2,
        status: 'lost',
        placedAt: '2026-01-01T15:00:00Z',
      },
      {
        event: 'Pendente',
        stake: 75,
        odds: 7,
        status: 'pending',
        placedAt: '2026-01-03T15:00:00Z',
      },
    ]);
    await open(page, '/optimizer', '[data-testid="source-random"]');
    await page.getByTestId('source-bankroll').click();
    await expect(page.getByTestId('mode-simple')).toHaveCount(0);
    await page.getByTestId('opt-bankroll').click();
    const search = page.getByRole('combobox', { name: 'Pesquisar' });
    await search.fill('sem nenhum resultado');
    await expect(page.getByText('Nenhum resultado')).toBeVisible();
    await search.fill(b.name);
    await search.press('ArrowDown');
    await search.press('Enter');
    await expect(page.getByTestId('opt-odds')).toHaveCount(0);
    await page.getByTestId('mode-intermediate').click();
    await page.getByTestId('onWin-reset').check();
    await page.getByTestId('onLoss-mul').click();
    await page.getByTestId('onLoss-value').fill('2');
    const response = await simulate(page);
    expect(response.request().postDataJSON().source).toEqual({
      kind: 'bankroll',
      replay: true,
      bankrollId: b.id,
    });
    await expect(
      page.getByTestId('opt-results').getByRole('row', { name: 'Lucro R$ 20,00 R$ 10,00' }),
    ).toBeVisible();
    const data = await response.json();
    expect(data.highlighted.curve).toEqual([500, 490, 510]);
    expect(data.baseline.curve).toEqual([500, 480, 520]);
    await expect(page.getByTestId('opt-results').locator('.recharts-line-curve')).toHaveCount(2);
  });

  test('bloqueia entrada inválida sem inventar um resultado', async ({ page }) => {
    await open(page, '/optimizer', '[data-testid="source-random"]');
    await page.getByTestId('source-random').click();
    await page.getByTestId('mode-simple').click();
    await page.getByTestId('opt-bets').fill('0');
    await page.getByTestId('opt-run').click();
    await expect(page.getByTestId('opt-error')).toHaveText(
      'O número de apostas deve ficar entre 1 e 5000.',
    );
    await expect(page.getByTestId('opt-results')).toHaveCount(0);
  });
});
