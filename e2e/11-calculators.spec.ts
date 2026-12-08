import type { Page } from '@playwright/test';
import { dialog, expect, open, test } from './fixtures';

const calculators = [
  ['dutching', 'Dutching'],
  ['surebet', 'Surebet'],
  ['distribution', 'Distribuição de apostas'],
  ['hedge', 'Cotação ao vivo para cobrir'],
  ['implied', 'Probabilidades de cotação'],
  ['target', 'Lucros a adquirir'],
  ['roi', 'Calcular ROI %'],
  ['stake-percent', 'Calcular valor(%) em função do capital'],
  ['payout', 'Calcular RAJ'],
] as const;

const openList = (page: Page) => open(page, '/calculator', '[data-testid="calc-dutching"]');
const panel = (page: Page) => dialog(page);
const result = (page: Page) => panel(page).getByRole('status');
const field = (page: Page, name: string) => panel(page).getByLabel(name, { exact: true });

async function openCalculator(page: Page, id: (typeof calculators)[number][0]) {
  await page.getByTestId('calc-' + id).click();
  await expect(panel(page)).toBeVisible();
}

test.describe('Calculadoras', () => {
  test('mostra as nove calculadoras na ordem da referência', async ({ page }) => {
    await openList(page);
    await expect(page.getByRole('main').getByRole('button')).toHaveText([
      ...calculators.slice(0, -1).map(([, title]) => title),
      'Calcular RAJ (Retorno ao Jogador (RTP))',
    ]);
    for (const [id, title] of calculators) {
      await openCalculator(page, id);
      await expect(panel(page).getByRole('heading', { name: title, exact: true })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(panel(page)).toHaveCount(0);
    }
  });

  test('Dutching: cinco opções vazias, divisão, adição, remoção e cotação inválida', async ({
    page,
  }) => {
    await openList(page);
    await openCalculator(page, 'dutching');
    await expect(field(page, 'Valor total')).toHaveValue('100');
    await expect(panel(page).getByRole('textbox', { name: /^Cotação / })).toHaveCount(5);
    await expect(result(page)).toHaveCount(0);
    await field(page, 'Cotação 1').fill('2');
    await field(page, 'Cotação 2').fill('4');
    await expect(page.getByTestId('calc-result-stake-0')).toHaveValue('66,67');
    await expect(page.getByTestId('calc-result-stake-1')).toHaveValue('33,33');
    await expect(result(page)).toContainText('33,34');
    await panel(page).getByRole('button', { name: 'Adicionar cotação' }).click();
    await expect(field(page, 'Cotação 6')).toBeVisible();
    await panel(page).getByRole('button', { name: 'Remover cotação 6' }).click();
    await expect(field(page, 'Cotação 6')).toHaveCount(0);
    await field(page, 'Cotação 1').fill('1');
    await expect(result(page)).toHaveCount(0);
    await expect(page.getByTestId('calc-result-stake-0')).toHaveValue('');
  });

  test('Surebet: distingue uma combinação rentável de duas cotações sem arbitragem', async ({
    page,
  }) => {
    await openList(page);
    await openCalculator(page, 'surebet');
    await field(page, 'Cotação 1').fill('2,2');
    await field(page, 'Cotação 2').fill('2,2');
    await expect(result(page)).toContainText('10,00%');
    await expect(result(page).getByText('50,00', { exact: true })).toHaveCount(2);
    await field(page, 'Cotação 1').fill('1,5');
    await field(page, 'Cotação 2').fill('1,5');
    await expect(result(page)).toHaveText('Nenhum surebet encontrado');
  });

  test('Distribuição: alterna a técnica e recalcula o ganho da cobertura', async ({ page }) => {
    await openList(page);
    await openCalculator(page, 'distribution');
    await field(page, 'Cotação de vitória').fill('3');
    await field(page, 'Cotação de cobertura').fill('2');
    await expect(result(page)).toContainText(['100,00', '1,500']);
    await field(page, 'Técnica de cobertura').selectOption({ label: 'Dupla oportunidade' });
    await expect(result(page)).toContainText(['120,00', '1,200']);
  });

  test('Cobertura ao vivo: saídas permanecem não editáveis', async ({ page }) => {
    await openList(page);
    await openCalculator(page, 'hedge');
    await expect(field(page, 'Cotação ao vivo para cobrir')).toBeDisabled();
    await expect(field(page, 'Valor ao vivo para cobrir')).toBeDisabled();
    await field(page, 'Cotação pré-jogo').fill('3');
    await field(page, 'Valor pré-jogo').fill('100');
    await expect(field(page, 'Cotação ao vivo para cobrir')).toHaveValue('1,500');
    await expect(field(page, 'Valor ao vivo para cobrir')).toHaveValue('200,00');
    await expect(result(page).filter({ hasText: 'Para um lucro de 10%' })).toBeVisible();
  });

  test('Probabilidades e RAJ: seções independentes de três e duas opções', async ({ page }) => {
    await openList(page);
    await openCalculator(page, 'implied');
    await field(page, 'Equipa 1').first().fill('3');
    await field(page, 'Empate').fill('2');
    await field(page, 'Equipa 2').first().fill('4');
    await expect(result(page)).toContainText(/30,77%.*46,15%.*23,08%/);
    await page.keyboard.press('Escape');
    await openCalculator(page, 'payout');
    await field(page, 'Equipa 1').last().fill('1,9');
    await field(page, 'Equipa 2').last().fill('1,9');
    await expect(result(page)).toContainText('95,00%');
  });

  test('Lucros, ROI e porcentagem de capital só calculam após a entrada de dados', async ({
    page,
  }) => {
    await openList(page);
    const cases = [
      ['target', ['Lucro desejado', '100'], ['Cotação', '2,5'], '66,67'],
      ['roi', ['Lucro total', '520'], ['Valor total', '4300'], '12,09%'],
      ['stake-percent', ['Valor em %', '2'], ['Capital', '1000'], '20,00'],
    ] as const;
    for (const [id, [labelA, a], [labelB, b], output] of cases) {
      await openCalculator(page, id);
      await expect(field(page, labelA)).toHaveValue('');
      await expect(field(page, labelB)).toHaveValue('');
      await expect(result(page)).toHaveCount(0);
      await field(page, labelA).fill(a);
      await field(page, labelB).fill(b);
      await expect(result(page)).toContainText(output);
      await page.keyboard.press('Escape');
    }
  });

  test('aumentar apenas a fonte preserva a largura e a altura dos controles', async ({ page }) => {
    await openList(page);
    const card = page.getByTestId('calc-stake-percent');
    const measure = (locator: typeof card) =>
      locator.evaluate((el) => {
        const { width, height } = getComputedStyle(el);
        return [width, height];
      });
    const normalCard = await measure(card);
    await openCalculator(page, 'dutching');
    const controls = [panel(page), field(page, 'Cotação 1'), field(page, 'Valor total')];
    const normalControls = await Promise.all(controls.map(measure));
    await page.addStyleTag({
      content: 'main *, [role="dialog"] * { font-size: 20px !important; }',
    });
    expect(await measure(card)).toEqual(normalCard);
    expect(await Promise.all(controls.map(measure))).toEqual(normalControls);
  });
});
