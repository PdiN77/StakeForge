import type { Page } from '@playwright/test';
import { dialog, expect, open, test, toast, uid } from './fixtures';

const KINDS: { kind: string; title: string; one: string }[] = [
  { kind: 'sports', title: 'Esportes', one: 'esporte' },
  { kind: 'competitions', title: 'Competições', one: 'competição' },
  { kind: 'bookmakers', title: 'Casas de apostas', one: 'casa de aposta' },
  { kind: 'categories', title: 'Categorias', one: 'categoria' },
  { kind: 'bet-types', title: 'Tipos de aposta', one: 'tipo de aposta' },
  { kind: 'methods', title: 'Métodos', one: 'método' },
];

const tableRows = (page: Page) => page.getByTestId('lookup-table').locator('tbody tr');
const row = (page: Page, name: string) =>
  tableRows(page).filter({ has: page.getByText(name, { exact: true }) });
const names = (page: Page) => tableRows(page).locator('td:first-child');

test('Tipsters: drawer medido cria, busca, edita e exclui o site @mobile', async ({ page }) => {
  const name = `Tipster fictício ${uid()}`;
  await open(page, '/configuration/tipsters', '[data-testid="add-lookup"]');
  await page.getByTestId('add-lookup').click();
  const pane = page.getByRole('dialog', { name: 'Adicionar tipster' });
  await expect(pane.getByRole('button', { name: 'Adicionar', exact: true })).toBeDisabled();
  await expect(pane.getByText('Cor', { exact: true })).toHaveCount(0);
  const website = pane.getByRole('textbox', { name: 'Site do tipster' });
  expect(await website.evaluate((e) => e.parentElement?.getBoundingClientRect().height)).toBe(52);
  await pane.getByRole('textbox', { name: 'Nome do tipster' }).fill(name);
  await website.fill('site-teste-sem-protocolo');
  await pane.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await page.getByTestId('lookup-search').fill(name);
  const item = page.getByTestId('lookup-cards').getByRole('button', { name: new RegExp(name) });
  await expect(item).toContainText('site-teste-sem-protocolo');
  await item.click();
  const edit = page.getByRole('dialog', { name });
  await edit.getByRole('textbox', { name: 'Site do tipster' }).fill('https://example.com/edicao');
  await edit.getByRole('button', { name: 'Editar', exact: true }).click();
  await expect(item).toContainText('https://example.com/edicao');
  await item.click();
  await edit.getByRole('button', { name: 'Remover tipster' }).click();
  await page.getByTestId('lookup-delete-confirm').click();
  await expect(item).toHaveCount(0);
});

test.describe('Configuração (cadastros)', () => {
  test('/configuration abre em Casas de apostas', async ({ page }) => {
    await page.goto('/configuration');
    await expect(page).toHaveURL(/\/configuration\/bookmakers$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Casas de apostas' })).toBeVisible();
    await expect(page.getByTestId('sidebar').getByTestId('nav-config-bookmakers')).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  for (const { kind, title, one } of KINDS) {
    test(`${title}: criar, buscar, editar e excluir um item sem uso`, async ({
      page,
      api,
      consoleGuard,
    }) => {
      const id = uid();
      const name = `Zz ${one} ${id}`;
      const renamed = `Zz ${one} ${id} editado`;
      await open(page, `/configuration/${kind}`, '[data-testid="add-lookup"]');
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await expect(page.getByTestId('add-lookup')).toHaveText(`Adicionar ${one}`);
      const before = (await api.get(`/${kind}`)).total as number;

      // ---- criar ----
      await page.getByTestId('add-lookup').click();
      const dlg = dialog(page);
      await expect(dlg.getByRole('heading', { name: `Adicionar ${one}` })).toBeVisible();
      await page.getByTestId('lookup-save').click();
      await expect(dlg.getByRole('alert')).toHaveText('Informe o nome.');
      await page.getByTestId('lookup-name').fill(name);
      if (kind === 'bookmakers') {
        await page.getByTestId('lookup-commission').fill('250');
        await page.getByTestId('lookup-save').click();
        await expect(dlg.getByRole('alert')).toHaveText('Use um percentual entre 0 e 100.');
        await page.getByTestId('lookup-commission').fill('4,5');
      }
      if (kind === 'competitions')
        await page.getByTestId('lookup-sport').selectOption({ label: 'Futebol' });
      await dlg.getByRole('radio', { name: '#22c55e' }).click();
      await expect(dlg.getByRole('radio', { name: '#22c55e' })).toHaveAttribute(
        'aria-checked',
        'true',
      );
      await page.getByTestId('lookup-save').click();
      await expect(toast(page, 'Item criado.')).toBeVisible();
      await expect(dlg).toHaveCount(0);
      await expect(row(page, name)).toHaveCount(1);
      await expect(page.getByTestId('lookup-table')).toContainText(
        `${before + 1} ${before + 1 === 1 ? 'item' : 'itens'}`,
      );
      await expect(
        row(page, name)
          .locator('td')
          .nth(kind === 'bookmakers' || kind === 'competitions' ? 2 : 1),
      ).toHaveText('0'); // nenhuma aposta usa
      if (kind === 'bookmakers') await expect(row(page, name)).toContainText('4,50%');
      if (kind === 'competitions') await expect(row(page, name)).toContainText('Futebol');
      const created = (
        (await api.get(`/${kind}`)).data as {
          id: number;
          name: string;
          color: string | null;
          commission?: number;
        }[]
      ).find((x) => x.name === name)!;
      expect(created.color).toBe('#22c55e');
      if (kind === 'bookmakers') expect(created.commission).toBe(4.5);

      // nome repetido → erro no próprio campo (competições podem repetir o nome: a API permite de propósito)
      if (kind !== 'competitions') {
        consoleGuard.allow(/status of 409/);
        await page.getByTestId('add-lookup').click();
        await page.getByTestId('lookup-name').fill(name);
        await page.getByTestId('lookup-save').click();
        await expect(dlg.getByRole('alert')).toContainText('com esse nome');
        await expect(page.getByTestId('lookup-name')).toHaveAttribute('aria-invalid', 'true');
        await dlg.getByRole('button', { name: 'Cancelar' }).click();
        expect((await api.get(`/${kind}`)).total).toBe(before + 1);
      }

      // ---- buscar ----
      await page.getByTestId('lookup-search').fill(id);
      await expect(tableRows(page)).toHaveCount(1);
      await expect(page.getByTestId('lookup-table')).toContainText('1 item');
      await page.getByTestId('lookup-search').fill(id.toUpperCase()); // sem diferenciar maiúsculas
      await expect(row(page, name)).toHaveCount(1);
      await page.getByTestId('lookup-search').fill(`nada-${id}`);
      await expect(page.getByTestId('lookup-table')).toContainText('Sem dados para mostrar.');
      await page.getByTestId('lookup-search').fill(id);

      // ---- editar ----
      await row(page, name).getByTestId('lookup-edit').click();
      await expect(dlg.getByRole('heading', { name: `Editar ${one}` })).toBeVisible();
      await expect(page.getByTestId('lookup-name')).toHaveValue(name);
      if (kind === 'bookmakers')
        await expect(page.getByTestId('lookup-commission')).toHaveValue('4.5');
      await page.getByTestId('lookup-name').fill(renamed);
      await dlg.getByRole('radio', { name: 'Sem cor' }).click();
      await page.getByTestId('lookup-save').click();
      await expect(toast(page, 'Alterações salvas.')).toBeVisible();
      await expect(row(page, renamed)).toHaveCount(1);
      await expect(row(page, name)).toHaveCount(0);
      expect(await api.get(`/${kind}/${created.id}`)).toMatchObject({ name: renamed, color: null });

      // ---- excluir (sem uso: confirmação simples) ----
      await row(page, renamed).getByTestId('lookup-delete').click();
      await expect(dlg.getByRole('heading', { name: `Excluir ${one}` })).toBeVisible();
      await expect(dlg).toContainText(`"${renamed}" será apagado. Não dá para desfazer.`);
      await expect(page.getByTestId('lookup-in-use')).toHaveCount(0);
      await dlg.getByRole('button', { name: 'Cancelar' }).click();
      await expect(row(page, renamed)).toHaveCount(1);
      await row(page, renamed).getByTestId('lookup-delete').click();
      await page.getByTestId('lookup-delete-confirm').click();
      await expect(toast(page, 'Item excluído.')).toBeVisible();
      await expect(row(page, renamed)).toHaveCount(0);
      await page.getByTestId('lookup-search').fill('');
      await expect(page.getByTestId('lookup-table')).toContainText(
        `${before} ${before === 1 ? 'item' : 'itens'}`,
      );
      expect((await api.get(`/${kind}`)).total).toBe(before);
    });
  }

  test('item em uso: exige reatribuir as apostas antes de excluir', async ({ page, api }) => {
    const id = uid();
    const used = await api.lookup('bookmakers', `Em uso ${id}`);
    const target = await api.lookup('bookmakers', `Destino ${id}`);
    const b = await api.bankroll({ name: `Config ${id}` });
    const bets = await api.bets(b.id, [
      { event: 'C1', stake: 10, bookmakerId: used.id },
      { event: 'C2', stake: 10, bookmakerId: used.id, status: 'won' },
      { event: 'C3', stake: 10, bookmakerId: target.id },
    ]);
    await open(page, '/configuration/bookmakers', '[data-testid="lookup-table"]');
    await page.getByTestId('lookup-search').fill(id);
    await expect(tableRows(page)).toHaveCount(2);
    await expect(row(page, used.name).locator('td').nth(2)).toHaveText('2'); // coluna Apostas
    await expect(row(page, target.name).locator('td').nth(2)).toHaveText('1');

    await row(page, used.name).getByTestId('lookup-delete').click();
    const dlg = dialog(page);
    await expect(page.getByTestId('lookup-in-use')).toBeVisible();
    await expect(page.getByTestId('lookup-in-use')).toContainText(
      `"${used.name}" está em uso por 2 aposta(s). Escolha o que fazer com elas antes de excluir.`,
    );
    // sem escolher o destino não dá para excluir
    await expect(page.getByTestId('lookup-delete-confirm')).toBeDisabled();
    // o próprio item não aparece como destino
    const options = await page.getByTestId('lookup-reassign').locator('option').allTextContents();
    expect(options).not.toContain(used.name);
    expect(options).toContain(target.name);
    expect(options).toContain('Deixar as apostas sem este campo');

    await page.getByTestId('lookup-reassign').selectOption({ label: target.name });
    await expect(page.getByTestId('lookup-delete-confirm')).toBeEnabled();
    await page.getByTestId('lookup-delete-confirm').click();
    await expect(toast(page, 'Item excluído.')).toBeVisible();
    await expect(dlg).toHaveCount(0);
    await expect(row(page, used.name)).toHaveCount(0);
    await expect(row(page, target.name).locator('td').nth(2)).toHaveText('3'); // herdou as 2 apostas
    for (const bet of bets) expect((await api.get(`/bets/${bet.id}`)).bookmakerId).toBe(target.id);

    // as apostas mostram a nova casa no bankroll
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    await expect(page.getByTestId('bet-row').filter({ hasText: target.name })).toHaveCount(3);
    await api.delete(`/bankrolls/${b.id}`);
    await api.delete(`/bookmakers/${target.id}`);
  });

  test('item em uso: "deixar as apostas sem este campo" força a exclusão', async ({
    page,
    api,
    request,
  }) => {
    const id = uid();
    const tipster = await api.lookup('tipsters', `Tipster em uso ${id}`);
    const b = await api.bankroll({ name: `Config força ${id}` });
    const [bet] = await api.bets(b.id, [{ event: 'T1', stake: 10, tipsterId: tipster.id }]);

    // a API protege: sem reatribuir nem forçar, 409
    const refused = await request.delete(`/api/v1/tipsters/${tipster.id}`);
    expect(refused.status()).toBe(409);
    expect((await refused.json()).error.message).toContain('em uso por 1 aposta(s)');

    await open(page, '/configuration/tipsters', '[data-testid="lookup-table"]');
    await page.getByTestId('lookup-search').fill(id);
    await row(page, tipster.name).getByTestId('lookup-delete').click();
    await expect(page.getByTestId('lookup-in-use')).toContainText('está em uso por 1 aposta(s)');
    await expect(page.getByTestId('lookup-delete-confirm')).toBeDisabled();
    await page.getByTestId('lookup-reassign').selectOption('__none__');
    await page.getByTestId('lookup-delete-confirm').click();
    await expect(toast(page, 'Item excluído.')).toBeVisible();
    await expect(row(page, tipster.name)).toHaveCount(0);
    expect((await request.get(`/api/v1/tipsters/${tipster.id}`)).status()).toBe(404);
    // a aposta continua existindo, só sem tipster
    expect(await api.get(`/bets/${bet!.id}`)).toMatchObject({ event: 'T1', tipsterId: null });
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('a tabela ordena por nome e por número de apostas', async ({ page }) => {
    await open(page, '/configuration/sports', '[data-testid="lookup-table"]');
    const table = page.getByTestId('lookup-table');
    await expect(table.getByRole('columnheader', { name: 'Nome' })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
    const sorted = async () => (await names(page).allTextContents()).map((s) => s.trim());
    const asc = await sorted();
    expect(asc.length).toBeGreaterThan(5);
    expect(asc).toEqual([...asc].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
    await table.getByRole('columnheader', { name: 'Nome' }).getByRole('button').click();
    expect(await sorted()).toEqual([...asc].reverse());
    // por apostas: os esportes da demonstração (com apostas) vêm primeiro
    await table.getByRole('columnheader', { name: 'Apostas' }).getByRole('button').click();
    await expect(table.getByRole('columnheader', { name: 'Apostas' })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    const counts = (await tableRows(page).locator('td:nth-child(2)').allTextContents()).map((s) =>
      Number(s.replace(/\./g, '')),
    );
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    expect(counts[0]).toBeGreaterThan(0);
    await expect(tableRows(page).first()).toContainText('Futebol');
  });
});
