import type { Page } from '@playwright/test';
import { expect, freezeTime, open, rows, test, uid, menuItem } from './fixtures';

async function pickPeriod(page: Page, label: string) {
  await page.getByTestId('chart-menu').click();
  await menuItem(page, label).click();
}
async function sortBy(page: Page, label: string) {
  await page.getByTestId('menu-tools').click();
  await menuItem(page, label).click();
}

test.describe('Detalhe do bankroll: visão geral', () => {
  test('4 KPIs com valores calculados à mão', async ({ page, api }) => {
    // banca 1000 · ganha 100 @ 2,50 (+150) · perdida 50 (−50) · pendente 30
    const b = await api.bankroll({ name: `KPIs ${uid()}` });
    await api.bets(b.id, [
      { event: 'Ganha', stake: 100, odds: 2.5, status: 'won' },
      { event: 'Perdida', stake: 50, odds: 2, status: 'lost' },
      { event: 'Pendente', stake: 30, odds: 2 },
    ]);
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    await expect(page.getByTestId('bankroll-title')).toHaveText(b.name);
    const kpis = page.locator('[data-testid^="kpi-"]');
    await expect(kpis).toHaveCount(4);
    const bets = page.getByTestId('kpi-bets');
    await expect(bets).toContainText('Apostas');
    await expect(bets).toContainText('2'); // só as liquidadas
    await expect(bets).toHaveAttribute('title', '1 pendente');
    const profit = page.getByTestId('kpi-profit');
    await expect(profit).toContainText('+R$ 100,00'); // 150 − 50
    const roi = page.getByTestId('kpi-roi');
    await expect(roi).toContainText('66,67%'); // 100 / 150
    const prog = page.getByTestId('kpi-progression');
    await expect(prog).toContainText('10,00%'); // 100 / 1000
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('gráfico de evolução renderiza a curva e alterna Lucro/Capital e período', async ({
    page,
    api,
  }) => {
    await freezeTime(page);
    const b = await api.bankroll({ name: `Gráfico ${uid()}` });
    await api.bets(b.id, [
      { stake: 100, odds: 2, status: 'won', placedAt: '2026-03-10T15:00:00.000Z' },
      { stake: 50, odds: 2, status: 'lost', placedAt: '2026-04-10T15:00:00.000Z' },
      { stake: 100, odds: 3, status: 'won', placedAt: '2026-05-01T15:00:00.000Z' },
    ]);
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    const chart = page.getByTestId('equity-chart');
    await expect(chart.getByRole('heading', { name: 'Lucro acumulado' })).toBeVisible();
    const curve = chart.locator('path.recharts-area-curve');
    await expect(curve).toHaveCount(1);
    const d = await curve.getAttribute('d');
    expect(d!.length).toBeGreaterThan(20);
    await expect(chart.locator('.recharts-reference-line')).toHaveCount(1); // linha do zero no modo Lucro

    await chart.getByRole('radio', { name: 'Capital' }).click();
    await expect(chart.getByRole('heading', { name: 'Capital' })).toBeVisible();
    await expect(chart.locator('.recharts-reference-line')).toHaveCount(0);
    await expect(curve).toHaveCount(1);

    // 30 dias a partir do "agora" fixo (15/06): nenhuma aposta liquidada desde 16/05 → sem curva
    await pickPeriod(page, '30 dias');
    await expect(
      chart.getByText('O gráfico aparece quando houver apostas liquidadas neste período.'),
    ).toBeVisible();
    // 90 dias (desde 17/03): entram as de abril e maio
    const curveReq = page.waitForResponse(
      (r) => r.url().includes('/equity-curve') && r.url().includes('from=2026-03-17'),
    );
    await pickPeriod(page, '90 dias');
    const body = await (await curveReq).json();
    expect(body.points.map((p: { bets: number }) => p.bets)).toEqual([0, 1, 2]);
    await expect(curve).toHaveCount(1);
    await pickPeriod(page, 'Tudo');
    await expect(curve).toHaveCount(1);
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('bankroll vazio mostra o estado vazio e a mensagem do gráfico', async ({ page, api }) => {
    const b = await api.bankroll({ name: `Vazio ${uid()}` });
    await open(page, `/bankroll/${b.id}`, '[data-testid="bankroll-title"]');
    await expect(page.getByText('Nenhuma aposta ainda')).toBeVisible();
    await expect(page.getByTestId('equity-chart')).toContainText(
      'O gráfico aparece quando houver apostas liquidadas neste período.',
    );
    await expect(page.getByTestId('kpi-bets')).toContainText('0');
    await expect(page.getByTestId('kpi-profit')).toContainText('R$ 0,00');
    await expect(page.getByTestId('kpi-roi')).toContainText('—');
    await expect(rows(page)).toHaveCount(0);
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('apostas agrupadas por mês, com o total de cada mês', async ({ page, api }) => {
    const b = await api.bankroll({ name: `Meses ${uid()}` });
    await api.bets(b.id, [
      { event: 'Abr A', stake: 100, odds: 2, status: 'won', placedAt: '2026-04-05T15:00:00.000Z' }, // +100
      { event: 'Abr B', stake: 30, odds: 2, status: 'lost', placedAt: '2026-04-20T15:00:00.000Z' }, // −30
      { event: 'Mai A', stake: 40, odds: 2, status: 'lost', placedAt: '2026-05-03T15:00:00.000Z' }, // −40
      { event: 'Jun A', stake: 10, odds: 3, status: 'won', placedAt: '2026-06-02T15:00:00.000Z' }, // +20
      { event: 'Jun B', stake: 10, odds: 2, status: 'void', placedAt: '2026-06-03T15:00:00.000Z' }, // 0
      { event: 'Jun C', stake: 10, odds: 2, placedAt: '2026-06-04T15:00:00.000Z' }, // pendente
    ]);
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    const groups = page.getByTestId('month-group');
    await expect(groups).toHaveCount(3);
    await expect(page.getByTestId('month-name')).toHaveText([
      'Junho 2026',
      'Maio 2026',
      'Abril 2026',
    ]);
    await expect(page.getByTestId('month-total')).toHaveText([
      '+R$ 20,00',
      '−R$ 40,00',
      '+R$ 70,00',
    ]);
    // só o mês mais recente começa aberto; dentro dele, um bloco por dia
    await expect(groups.nth(0).getByTestId('bet-title')).toHaveText(['Jun C', 'Jun B', 'Jun A']);
    await expect(groups.nth(0).getByTestId('day-group')).toHaveCount(3);
    await expect(groups.nth(0)).toContainText('Quinta-feira 04');
    await expect(groups.nth(1).getByTestId('bet-title')).toHaveCount(0);
    await groups.nth(1).getByTestId('month-toggle').click();
    await groups.nth(2).getByTestId('month-toggle').click();
    await expect(groups.nth(1).getByTestId('bet-title')).toHaveText(['Mai A']);
    await expect(groups.nth(2).getByTestId('bet-title')).toHaveText(['Abr B', 'Abr A']);
    await expect(groups.nth(0).getByTestId('month-total')).toHaveClass(/text-pos/);
    await expect(groups.nth(1).getByTestId('month-total')).toHaveClass(/text-neg/);

    // a soma dos meses bate com o KPI de lucro: 20 − 40 + 70 = +50
    await expect(page.getByTestId('kpi-profit')).toContainText('+R$ 50,00');

    // ordenar por outro critério desfaz o agrupamento por mês
    await sortBy(page, 'Maior lucro');
    await expect(page.getByTestId('month-name')).toHaveCount(0);
    await expect(page.getByTestId('bet-title').first()).toHaveText('Abr A');
    await sortBy(page, 'Mais antigas');
    await expect(page.getByTestId('month-name')).toHaveText([
      'Abril 2026',
      'Maio 2026',
      'Junho 2026',
    ]);
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('linha da aposta mostra odd, valor, ganho, lucro e status', async ({ page, api }) => {
    const b = await api.bankroll({ name: `Linha ${uid()}` });
    await api.bets(b.id, [
      {
        event: 'Linha ganha',
        stake: 40,
        odds: 2.5,
        status: 'won',
        placedAt: '2026-06-02T15:00:00.000Z',
      },
      { event: 'Linha pendente', stake: 20, odds: 1.8, placedAt: '2026-06-03T15:30:00.000Z' },
    ]);
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    const won = rows(page).filter({ hasText: 'Linha ganha' });
    await expect(won).toContainText('12:00'); // fuso America/Sao_Paulo; a data fica no bloco do dia
    await expect(won).toContainText('2,50');
    await expect(won).toContainText('R$ 40,00');
    await expect(won).toContainText('R$ 100,00'); // ganho
    await expect(won).toContainText('+R$ 60,00'); // lucro
    await expect(won).toContainText('Ganha');
    const pending = rows(page).filter({ hasText: 'Linha pendente' });
    await expect(pending).toContainText('12:30');
    await expect(pending).toContainText('1,80');
    await expect(pending).toContainText('R$ 36,00'); // ganho potencial
    await expect(pending).toContainText('R$ 16,00'); // lucro potencial
    await expect(pending).toContainText('Pendente');
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('50 apostas por página, com paginação em cima e embaixo', async ({ page, api }) => {
    const b = await api.bankroll({ name: `Paginação ${uid()}` });
    // 120 apostas em 3 dias seguidos, numeradas da mais antiga (001) para a mais nova (120)
    await api.bets(
      b.id,
      Array.from({ length: 120 }, (_, i) => ({
        event: `Aposta ${String(i + 1).padStart(3, '0')}`,
        stake: 10,
        odds: 2,
        status: i % 2 ? ('won' as const) : ('lost' as const),
        placedAt: new Date(Date.UTC(2026, 5, 1, 12, 0) + i * 60_000).toISOString(),
      })),
    );
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    const top = page.getByTestId('pager-top');
    const bottom = page.getByTestId('pager-bottom');
    await expect(top).toBeVisible();
    await expect(bottom).toBeVisible();

    await expect(rows(page)).toHaveCount(50);
    await expect(page.getByTestId('pager-top-text')).toHaveText('1–50 de 120 apostas');
    await expect(page.getByTestId('pager-bottom-text')).toHaveText('1–50 de 120 apostas');
    await expect(page.getByTestId('bet-title').first()).toHaveText('Aposta 120');
    await expect(page.getByTestId('bet-title').last()).toHaveText('Aposta 071');
    await expect(page.getByTestId('pager-top-prev')).toBeDisabled();
    await expect(page.getByTestId('pager-bottom-prev')).toBeDisabled();

    // avança pela paginação de baixo
    await page.getByTestId('pager-bottom-next').click();
    await expect(page).toHaveURL(/[?&]page=2$/);
    await expect(page.getByTestId('pager-top-text')).toHaveText('51–100 de 120 apostas');
    await expect(page.getByTestId('pager-bottom-text')).toHaveText('51–100 de 120 apostas');
    await expect(rows(page)).toHaveCount(50);
    await expect(page.getByTestId('bet-title').first()).toHaveText('Aposta 070');

    // avança pela de cima: última página, com 20
    await page.getByTestId('pager-top-next').click();
    await expect(page.getByTestId('pager-top-text')).toHaveText('101–120 de 120 apostas');
    await expect(rows(page)).toHaveCount(20);
    await expect(page.getByTestId('bet-title').last()).toHaveText('Aposta 001');
    await expect(page.getByTestId('pager-top-next')).toBeDisabled();
    await expect(page.getByTestId('pager-bottom-next')).toBeDisabled();

    // volta pela de cima e o total do mês continua sendo o do mês inteiro, não o da página
    await page.getByTestId('pager-top-prev').click();
    await expect(page.getByTestId('pager-top-text')).toHaveText('51–100 de 120 apostas');
    await expect(page.getByTestId('month-total')).toHaveText('R$ 0,00'); // 60 ganhas (+10) e 60 perdidas (−10)

    // a página abre direto pela URL
    await open(page, `/bankroll/${b.id}?page=3`, '[data-testid="bet-row"]');
    await expect(rows(page)).toHaveCount(20);
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('bankroll inexistente mostra erro em vez de quebrar', async ({ page, consoleGuard }) => {
    consoleGuard.allow(/status of 404/);
    await page.goto('/bankroll/999999');
    await expect(
      page.getByRole('alert').filter({ hasText: 'Não foi possível carregar' }),
    ).toBeVisible();
  });
});
