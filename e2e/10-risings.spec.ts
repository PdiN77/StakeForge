import type { Locator, Page } from '@playwright/test';
import { dialog, expect, open, test, toast, uid } from './fixtures';

const card = (page: Page, name: string) =>
  page
    .locator('[data-testid^="rising-card-"]')
    .filter({ has: page.getByRole('heading', { name, exact: true }) });
/** Linhas da tabela de passos: [passo, odd, valor, ganho, lucro acumulado]. */
async function steps(scope: Locator): Promise<string[][]> {
  return scope
    .getByTestId('rising-steps')
    .locator('tbody tr')
    .evaluateAll((trs) =>
      trs.map((tr) =>
        Array.from(tr.querySelectorAll('td'))
          .slice(0, 5)
          .map((td) => (td.textContent ?? '').trim()),
      ),
    );
}

test.describe('Valores progressivos', () => {
  test('o exemplo tem números consistentes: 100 → 1,52 · 1,60 · 1,45 · 1,51 · 1,51', async ({
    page,
  }) => {
    await page.route('**/api/v1/risings', (route) =>
      route.fulfill({ json: { data: [], total: 0 } }),
    );
    await open(page, '/risings', '[data-testid="rising-example"]');
    await page.getByTestId('rising-example').click();
    const dlg = dialog(page);
    await expect(dlg.getByRole('heading', { name: 'Exemplo de progressão' })).toBeVisible();
    await expect(dlg).toContainText(
      'Valor inicial 100,00. Cada valor é o ganho do passo anterior.',
    );
    const rows = await steps(dlg);
    // conferido à mão: 100×1,52 = 152 · 152×1,6 = 243,20 · 243,20×1,45 = 352,64 · 352,64×1,51 = 532,4864 · ×1,51 = 804,054464
    expect(rows).toEqual([
      ['1', '1,52', '100,00', '152,00', '+52,00'],
      ['2', '1,60', '152,00', '243,20', '+143,20'],
      ['3', '1,45', '243,20', '352,64', '+252,64'],
      ['4', '1,51', '352,64', '532,49', '+432,49'],
      ['5', '1,51', '532,49', '804,05', '+704,05'],
    ]);
    // a regra da progressão: o valor de cada passo é exatamente o ganho do passo anterior
    for (let i = 1; i < rows.length; i++)
      expect(rows[i]![2], `valor do passo ${i + 1}`).toBe(rows[i - 1]![3]);
    expect(rows[0]![2]).toBe('100,00');
    await expect(dlg).toContainText('Com os 5 passos ganhos, 100,00 viram 804,05.');
    await expect(dlg.getByTestId('rising-steps').locator('tbody tr').first()).toContainText(
      'Pendente',
    );
    await expect(dlg.getByRole('combobox')).toHaveCount(0); // o exemplo é só leitura
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
  });

  test('criar, consultar, validar etapa, editar e excluir', async ({ page, api }) => {
    const name = `Progressão ${uid()}`;
    await open(page, '/risings', '[data-testid="add-rising"]');
    await page.getByTestId('add-rising').click();
    const dlg = dialog(page);
    await expect(dlg.getByRole('heading', { name: 'Adicionar progressão' })).toBeVisible();
    await dlg.getByTestId('rising-save').click();
    await expect(dlg.getByTestId('rising-name')).toHaveAttribute('aria-invalid', 'true');
    await dlg.getByTestId('rising-name').fill(name);
    await dlg.getByTestId('rising-stake').fill('100');
    await dlg.getByTestId('rising-target').fill('90');
    await dlg.getByTestId('rising-count').fill('4');
    await expect(dlg.getByText('O objetivo precisa ser maior que o valor inicial.')).toBeVisible();
    await dlg.getByTestId('rising-target').fill('800');
    const preview = dlg.getByTestId('rising-preview').locator('li');
    await expect(preview).toHaveCount(4);
    await expect(preview.first()).toContainText('168,18');
    await expect(preview.last()).toContainText('800,00');
    await dlg.getByTestId('rising-save').click();
    const c = card(page, name);
    await expect(c.getByTestId('rising-count-completed')).toHaveText('0 / 4');
    await expect(c.getByTestId('rising-current')).toHaveText('—');

    await c.getByRole('button', { name: `Ver ${name}` }).click();
    await expect(dlg.getByRole('heading', { name })).toBeVisible();
    await expect(dlg.getByTestId('rising-detail-steps').locator('li')).toHaveCount(4);
    await expect(dlg.getByRole('combobox')).toHaveCount(0);
    await dlg.getByRole('button', { name: 'Modificar progressão' }).click();
    await expect(dlg.getByTestId('rising-odds-2')).toBeDisabled();
    await expect(dlg.getByTestId('rising-amount-1')).toBeDisabled();
    const initialNext = await dlg.getByTestId('rising-amount-2').inputValue();
    await dlg.getByTestId('rising-odds-1').fill('2');
    await expect(dlg.getByTestId('rising-gain-1')).toHaveValue('200,00');
    await expect(dlg.getByTestId('rising-amount-2')).toHaveValue(initialNext);

    await dlg.getByTestId('rising-status-1').selectOption('won');
    await expect(dlg.getByTestId('rising-stake')).toBeDisabled();
    await expect(dlg.getByTestId('rising-odds-1')).toBeDisabled();
    await expect(dlg.getByTestId('rising-amount-2')).toHaveValue('200,00');
    await expect(dlg.getByTestId('rising-amount-2')).toBeEnabled();
    await expect(dlg.getByTestId('rising-odds-2')).toHaveValue('1,590');
    await dlg.getByTestId('rising-amount-2').fill('150');
    await dlg.getByTestId('rising-odds-2').fill('1,5');
    await dlg.getByTestId('rising-status-2').selectOption('won');
    await expect(dlg.getByTestId('rising-amount-3')).toHaveValue('225,00');
    await dlg.getByTestId('rising-name').fill(`${name} editada`);
    await dlg.getByTestId('rising-save').click();
    await expect(toast(page, 'Progressão atualizada.')).toBeVisible();

    const updated = card(page, `${name} editada`);
    await expect(updated.getByTestId('rising-count-completed')).toHaveText('2 / 4');
    await expect(updated.getByTestId('rising-current')).toHaveText('225,00');
    const saved = (await api.get('/risings')).data.find(
      (r: { name: string }) => r.name === `${name} editada`,
    );
    expect(saved.goal).toBe(800);
    expect(saved.steps[1]).toMatchObject({ odds: 1.5, stake: 150, status: 'won' });
    await updated.getByRole('button', { name: `Editar ${name} editada` }).click();
    await expect(dlg.getByTestId('rising-target')).toHaveValue('800');
    await dlg.getByTestId('rising-status-1').selectOption('pending');
    await expect(dlg.getByTestId('rising-status-2')).toHaveValue('pending');
    await expect(dlg.getByTestId('rising-stake')).toBeEnabled();
    await page.keyboard.press('Escape');
    await expect(updated.getByTestId('rising-count-completed')).toHaveText('2 / 4');

    await updated.getByRole('button', { name: `Editar ${name} editada` }).click();
    await dlg.getByTestId('rising-delete').click();
    const confirmation = page.getByRole('dialog', { name: 'Excluir progressão' });
    await expect(confirmation).toContainText(`"${name} editada" será apagado.`);
    await confirmation.getByRole('button', { name: 'Cancelar' }).click();
    await dlg.getByTestId('rising-delete').click();
    await page.getByTestId('confirm-action').click();
    await expect(toast(page, 'Progressão excluída.')).toBeVisible();
    await expect(updated).toHaveCount(0);
  });

  test('arredondamentos medidos na prévia, na gravação e na primeira etapa validada @mobile', async ({
    page,
    api,
  }) => {
    const name = `Arredondamento ${uid()}`;
    let id: number | undefined;
    try {
      await open(page, '/risings', '[data-testid="add-rising"]');
      await page.getByTestId('add-rising').click();
      const dlg = dialog(page);
      await dlg.getByTestId('rising-name').fill(name);
      await dlg.getByTestId('rising-stake').fill('75,53');
      await dlg.getByTestId('rising-target').fill('1400');
      await dlg.getByTestId('rising-count').fill('5');
      const preview = dlg.getByTestId('rising-preview').locator('li');
      await expect(preview.first()).toContainText('135,43');
      await expect(preview.last()).toContainText('1.399,97');
      await dlg.getByTestId('rising-save').click();
      const c = card(page, name);
      await expect(c).toBeVisible();
      id = (await api.get('/risings')).data.find((item: { name: string }) => item.name === name).id;

      await c.getByRole('button', { name: `Editar ${name}` }).click();
      await expect(dlg.getByTestId('rising-gain-1')).toHaveValue('135,20');
      await expect(dlg.getByTestId('rising-amount-2')).toHaveValue('135,43');
      await expect(dlg.getByTestId('rising-gain-5')).toHaveValue('1.397,56');
      await dlg.getByTestId('rising-odds-1').fill('1,827');
      await dlg.getByTestId('rising-status-1').selectOption('won');
      await expect(dlg.getByTestId('rising-amount-2')).toHaveValue('138,22');
      await dlg.getByTestId('rising-save').click();
      await expect(c.getByTestId('rising-current')).toHaveText('138,22');
      await c.getByRole('button', { name: `Editar ${name}` }).click();
      await expect(dlg.getByTestId('rising-odds-1')).toHaveValue('1,830');
      await expect(dlg.getByTestId('rising-gain-1')).toHaveValue('138,22');
      await expect(dlg.getByTestId('rising-amount-2')).toHaveValue('138,22');
    } finally {
      if (id !== undefined) await api.delete(`/risings/${id}`);
    }
  });

  test('cartões, foco e dimensões da criação com fonte maior @mobile', async ({ page }) => {
    await open(page, '/risings', '[data-testid^="rising-card-"]');
    const c = card(page, 'Alavancagem de fim de semana');
    await expect(c.getByTestId('rising-count-completed')).toHaveText('2 / 4');
    await expect(c.getByTestId('rising-current')).toHaveText('121,50');
    const show = c.getByRole('button', { name: 'Ver Alavancagem de fim de semana' });
    await show.hover();
    await show.focus();
    await expect(show).toBeFocused();
    const add = page.getByTestId('add-rising');
    const box = await c.boundingBox();
    const addBox = await add.boundingBox();
    const font = await page.addStyleTag({
      content: 'main *, [role="dialog"] * { font-size: 20px !important; }',
    });
    await expect
      .poll(() => c.boundingBox())
      .toMatchObject({ width: box!.width, height: box!.height });
    await expect
      .poll(() => add.boundingBox())
      .toMatchObject({ width: addBox!.width, height: addBox!.height });
    await add.click();
    const field = page.getByTestId('rising-target');
    const dimensions = () =>
      field.evaluate((input) => {
        const { width, height } = input.getBoundingClientRect();
        return { width, height };
      });
    const enlarged = await dimensions();
    await font.evaluate((style) => style.remove());
    await expect.poll(dimensions).toEqual(enlarged);
  });
});
