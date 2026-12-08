import { betAction, dialog, expect, menuItem, open, rows, test, uid } from './fixtures';
import type { Page } from '@playwright/test';

test('formulários de aposta: validação recolhida, transição para múltipla e edição @mobile', async ({
  page,
  api,
}) => {
  const b = await api.bankroll();
  try {
    await open(page, `/bankroll/${b.id}`, '[data-testid="add-bet"]');
    await page.getByTestId('add-bet').click();
    const form = page.getByTestId('bet-form');
    await form.getByTestId('bet-event').fill('Evento do teste');
    const odds = form.getByTestId('bet-odds');
    await odds.fill('2');
    await odds.hover();
    await odds.focus();
    await expect(odds).toBeFocused();
    const bounds = await odds.boundingBox();
    const format = form.getByRole('radio', { name: 'Simples', exact: true });
    const formatBounds = await format.boundingBox();
    const style = await page.addStyleTag({
      content: '[role="dialog"] * { font-size: 20px !important; }',
    });
    await expect
      .poll(() => odds.boundingBox())
      .toMatchObject({ width: bounds!.width, height: bounds!.height });
    await expect
      .poll(() => format.boundingBox())
      .toMatchObject({ width: formatBounds!.width, height: formatBounds!.height });
    await style.evaluate((s) => s.remove());

    await form.getByTestId('bet-stake').fill('15');
    const details = form.getByTestId('toggle-details');
    const options = form.getByTestId('toggle-options');
    await details.click();
    await form.getByTestId('bet-probability').fill('110');
    await details.click();
    await options.click();
    await form.getByRole('checkbox', { name: 'Comissão' }).check();
    await form.getByLabel('Em %').fill('120');
    await options.click();
    await form.getByTestId('bet-save').click();
    await expect(details).toHaveAttribute('aria-expanded', 'true');
    await expect(options).toHaveAttribute('aria-expanded', 'true');
    await expect(form.getByText('Use uma probabilidade entre 0 e 100.')).toBeVisible();
    await expect(form.getByText('Use um percentual entre 0 e 100.')).toBeVisible();
    await form.getByTestId('bet-probability').fill('55');
    await form.getByLabel('Em %').fill('10');
    await form.getByTestId('add-selection').click();
    await form.getByRole('button', { name: 'Seleção 1', exact: true }).click();
    await expect(form.getByLabel('Evento da seleção 1')).toHaveValue('Evento do teste');
    await expect(form.getByTestId('selection-0-odds')).toHaveValue('2');
    await expect(form.getByTestId('selection-1')).toBeVisible();
    await expect(form.getByTestId(/^selection-\d+$/)).toHaveCount(2);
    await form.getByLabel('Evento da seleção 2').fill('Segundo evento');
    await form.getByTestId('selection-1-odds').fill('1,5');
    await form.getByTestId('bet-save').click();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('3,000');
    const title = (await rows(page).first().getByTestId('bet-title').innerText()).trim();
    await betAction(page, title, 'Editar');
    await expect(dialog(page).getByRole('heading', { name: 'Editar aposta' })).toBeVisible();
    await form.getByRole('button', { name: 'Seleção 2', exact: true }).click();
    await expect(form.getByTestId('selection-1-odds')).toHaveValue('1,500');
    await form.getByTestId('bet-stake').fill('25');
    await form.getByTestId('bet-save').click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(rows(page).first()).toContainText('25,00');
  } finally {
    await api.delete(`/bankrolls/${b.id}`);
  }
});

for (const type of ['single', 'system'] as const) {
  test(`adicionar e editar aposta ${type === 'single' ? 'simples' : 'de sistema'}`, async ({
    page,
    api,
  }) => {
    const b = await api.bankroll();
    try {
      await open(page, `/bankroll/${b.id}`, '[data-testid="add-bet"]');
      await page.getByTestId('add-bet').click();
      const form = page.getByTestId('bet-form');
      await form.getByTestId('bet-stake').fill('30');
      if (type === 'single') {
        await form.getByTestId('bet-event').fill('Teste simples');
        await form.getByTestId('bet-odds').fill('2');
      } else {
        await form.getByTestId('add-selection').click();
        await form.getByTestId('add-selection').click();
        await form.getByRole('radio', { name: 'Sistema' }).click();
        for (const [i, odds] of ['2', '3', '4'].entries()) {
          if (!(await form.getByTestId(`selection-${i}`).isVisible()))
            await form.getByRole('button', { name: `Seleção ${i + 1}`, exact: true }).click();
          await form.getByLabel(`Evento da seleção ${i + 1}`).fill(`Teste seleção ${i + 1}`);
          await form.getByTestId(`selection-${i}-odds`).fill(odds);
        }
        await form.getByRole('button', { name: '2/3', exact: true }).click();
        await form.getByTestId('system-stake-2/3').fill('10');
      }
      await form.getByTestId('bet-save').click();
      await expect(rows(page)).toHaveCount(1);
      const title = (await rows(page).first().getByTestId('bet-title').innerText()).trim();
      await betAction(page, title, 'Editar');
      if (type === 'system') {
        await expect(form.getByTestId('system-stake-2/3')).toHaveValue('10,00');
        await form.getByTestId('system-stake-2/3').fill('15');
      } else {
        await expect(form.getByTestId('bet-stake')).toHaveValue('30,00');
        await form.getByTestId('bet-stake').fill('45');
      }
      await form.getByTestId('bet-save').click();
      await expect(dialog(page)).toHaveCount(0);
      expect((await api.get(`/bankrolls/${b.id}/bets`)).data[0]).toMatchObject({
        type,
        stake: 45,
        ...(type === 'system'
          ? { systemSizes: [2], selections: [2, 3, 4].map((odds) => ({ odds })) }
          : { odds: 2 }),
      });
    } finally {
      await api.delete(`/bankrolls/${b.id}`);
    }
  });
}

const choices = async (page: Page, key: string, labels: string[]) => {
  const button = page.getByTestId(`filter-${key}`);
  await button.click();
  for (const label of labels)
    await dialog(page).getByRole('checkbox', { name: label, exact: true }).click();
  await button.click();
};

test('indicadores do cartão e do detalhe do bankroll abrem as áreas relacionadas', async ({
  page,
  api,
}) => {
  const b = await api.bankroll();
  const base = `/bankroll/${b.id}`;
  const destinations = [
    ['roi', 'progression', `/analyzer/${b.id}`, `${base}?view=stats`],
    ['profit', 'currentCapital', `${base}?view=calendar`, `${base}?view=stats`],
    ['hitRate', 'averageOdds', `/analyzer/${b.id}`, `/analyzer/${b.id}`],
    ['betCount', 'progression', `${base}?view=bets`, `${base}?view=stats`],
  ] as const;
  await page.addInitScript(() => {
    // O par configurado é lido do armazenamento local ao abrir a lista.
    const pair = sessionStorage.getItem('e2e-card-pair');
    if (pair) localStorage.setItem('sf-bankroll-card-stats', pair);
  });
  try {
    await api.bet(b.id, { event: 'Liquidação de teste', status: 'won', stake: 10 });
    await api.bet(b.id, { event: 'Pendente de teste', status: 'pending', stake: 10 });
    const card = page.getByTestId(`bankroll-card-${b.id}`);
    await open(page, '/bankrolls', `[data-testid="bankroll-card-${b.id}"]`);
    for (const [first, second, left, right] of destinations) {
      await page.evaluate(
        (pair) => sessionStorage.setItem('e2e-card-pair', JSON.stringify(pair)),
        [first, second],
      );
      for (const [indicator, path] of [
        [first, left],
        [second, right],
      ] as const) {
        await open(page, '/bankrolls', `[data-testid="bankroll-card-${b.id}"]`);
        const link = card.getByRole('link').filter({ has: page.getByTestId(`card-${indicator}`) });
        await expect(link).toHaveAttribute('href', path);
        await link.click();
        if (path.endsWith('?view=stats')) {
          await expect(dialog(page).getByRole('heading', { name: 'Estatísticas' })).toBeVisible();
        } else if (path.endsWith('?view=calendar')) {
          await expect(
            dialog(page).getByRole('heading', { name: 'Calendário de lucros' }),
          ).toBeVisible();
        } else if (path.endsWith('?view=bets')) {
          await expect(rows(page).first()).toBeInViewport();
        } else {
          await expect(page).toHaveURL(new URL(path, page.url()).href);
        }
      }
    }
    await open(page, '/bankrolls', `[data-testid="bankroll-card-${b.id}"]`);
    await card.getByTestId('card-pending').click();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('Pendente de teste');

    await open(page, base, '[data-testid="kpi-profit"]');
    await page
      .getByTestId('kpi-profit')
      .getByRole('button', { name: /^Lucros/ })
      .click();
    await expect(dialog(page).getByRole('heading', { name: 'Calendário de lucros' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page
      .getByTestId('kpi-progression')
      .getByRole('button', { name: /^Progressão/ })
      .click();
    await expect(dialog(page).getByRole('heading', { name: 'Estatísticas' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1440, height: 440 });
    await page
      .getByTestId('kpi-bets')
      .getByRole('button', { name: /^Apostas/ })
      .click();
    await expect(rows(page).first()).toBeInViewport();
    await page.getByTestId('kpi-roi').getByRole('button', { name: /^ROI/ }).click();
    await expect(page).toHaveURL(new URL(`/analyzer/${b.id}`, page.url()).href);
  } finally {
    await api.delete(`/bankrolls/${b.id}`);
  }
});

const statuses = [
  ['pending', 'Pendente'],
  ['won', 'Ganha'],
  ['lost', 'Perdida'],
  ['void', 'Reembolsada'],
  ['half_won', 'Meio ganha'],
  ['half_lost', 'Meio perdida'],
  ['cashout', 'Cashout'],
  ['cancelled', 'Cancelada'],
] as const;
const types = [
  ['single', 'Simples'],
  ['multiple', 'Múltipla'],
  ['system', 'Sistema'],
] as const;

for (const [type, typeLabel] of types) {
  test(`filtro Tipo × Estado: ${typeLabel} nos oito estados`, async ({ page, api }) => {
    test.setTimeout(65000);
    const b = await api.bankroll();
    try {
      for (const [status] of statuses) {
        await api.bet(b.id, {
          event: `Teste ${status}`,
          type,
          status,
          stake: 10,
          ...(status === 'cashout' && { cashoutValue: 17 }),
          ...(type !== 'single' && {
            selections: Array.from({ length: type === 'multiple' ? 2 : 3 }, (_, i) => ({
              event: `${status} seleção ${i + 1}`,
              odds: 2,
              status: 'pending',
            })),
          }),
          ...(type === 'system' && { systemSizes: [2] }),
        });
      }
      await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
      await expect(rows(page)).toHaveCount(8);
      let prev = '';
      for (const [status, statusLabel] of statuses) {
        await page.getByTestId('open-filters').click();
        if (!prev) await choices(page, 'type', [typeLabel]);
        await choices(page, 'status', prev ? [prev, statusLabel] : [statusLabel]);
        await page.getByTestId('filters-apply').click();
        const expected =
          type === 'system' && status.startsWith('half_')
            ? 0
            : type === 'system' && status === 'pending'
              ? 3
              : 1;
        await expect(rows(page)).toHaveCount(expected);
        if (expected) {
          for (const row of await rows(page).all()) {
            await expect(row.getByTestId('row-status')).toHaveAttribute('data-status', status);
          }
        } else {
          await expect(page.getByText('Nenhuma aposta com esses filtros')).toBeVisible();
        }
        prev = statusLabel;
      }
      await page.getByTestId('open-filters').click();
      await choices(page, 'status', ['Ganha']);
      await page.getByTestId('filter-stakeMin').fill('11');
      await page.getByTestId('filters-apply').click();
      await expect(rows(page)).toHaveCount(0);
      await page
        .getByTestId('active-filters')
        .getByRole('button', { name: 'Remover filtro: Valor mín.: 11' })
        .click();
      await expect(rows(page)).toHaveCount(2);
      await page.getByTestId('clear-filters').click();
      await expect(rows(page)).toHaveCount(8);
    } finally {
      await api.delete(`/bankrolls/${b.id}`);
    }
  });
}

test('combinar data, título, casa, tipo, estado, valor, cotação e flags no mesmo filtro', async ({
  page,
  api,
}) => {
  const b = await api.bankroll();
  const name = `Casa para filtro ${uid()}`;
  const bookmaker = await api.post<{ id: number }>('/bookmakers', { name });
  const match = {
    event: 'Rodada Beta',
    placedAt: '2026-06-10T15:00:00.000Z',
    bookmakerId: bookmaker.id,
    stake: 20,
    odds: 1.8,
    status: 'won' as const,
    live: true,
    freeBet: false,
  };
  try {
    await api.bets(b.id, [
      match,
      { ...match, event: 'Rodada Alfa' },
      { ...match, event: 'Rodada Beta dia fora', placedAt: '2026-06-12T15:00:00.000Z' },
      { ...match, event: 'Rodada Beta outra casa', bookmakerId: null },
      { ...match, event: 'Rodada Beta valor fora', stake: 30 },
      { ...match, event: 'Rodada Beta cotação fora', odds: 2.2 },
      { ...match, event: 'Rodada Beta não ao vivo', live: false },
      { ...match, event: 'Rodada Beta gratuita', freeBet: true },
      { ...match, event: 'Rodada Beta estado fora', status: 'lost' },
    ]);
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    await page.getByTestId('open-filters').click();
    for (const [key, value] of Object.entries({
      from: '2026-06-10',
      to: '2026-06-10',
      search: 'Rodada Beta',
      stakeMin: '15',
      stakeMax: '25',
      oddsMin: '1,75',
      oddsMax: '1,90',
    })) {
      await page.getByTestId(`filter-${key}`).fill(value);
    }
    await choices(page, 'bookmakerId', [name]);
    await choices(page, 'type', ['Simples']);
    await choices(page, 'status', ['Ganha']);
    await dialog(page)
      .getByRole('group', { name: 'Aposta ao vivo' })
      .getByRole('button', { name: 'Sim' })
      .click();
    await dialog(page)
      .getByRole('group', { name: 'Aposta gratuita' })
      .getByRole('button', { name: 'Não' })
      .click();
    await page.getByTestId('filters-apply').click();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).getByTestId('bet-title')).toHaveText('Rodada Beta');
    await page.reload();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).getByTestId('bet-title')).toHaveText('Rodada Beta');
  } finally {
    await api.delete(`/bankrolls/${b.id}`);
    await api.delete(`/bookmakers/${bookmaker.id}`);
  }
});

test('reordenar com setas e arrastar, persistir ao recarregar, arquivar e desarquivar', async ({
  page,
  api,
}) => {
  const a = await api.bankroll();
  const b = await api.bankroll();
  try {
    await open(page, '/bankrolls', '[data-testid="bankroll-link"]');
    const aCard = page.getByTestId(`bankroll-card-${a.id}`);
    const bCard = page.getByTestId(`bankroll-card-${b.id}`);
    const relative = () =>
      page
        .getByTestId('bankroll-link')
        .allTextContents()
        .then((values) => values.filter((v) => v === a.name || v === b.name));
    const before = await relative();
    await page.getByRole('button', { name: 'Parâmetros' }).click();
    await menuItem(page, 'Organizar').click();
    const second = before[1]!;
    await page.getByRole('button', { name: `Mover ${second} com as setas` }).press('ArrowLeft');
    await expect.poll(relative).toEqual([...before].reverse());
    await page.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await page.reload();
    await expect.poll(relative).toEqual([...before].reverse());
    await page.getByRole('button', { name: 'Parâmetros' }).click();
    await menuItem(page, 'Organizar').click();
    await page
      .getByRole('button', { name: `Mover ${second} com as setas` })
      .dragTo(second === b.name ? aCard : bCard);
    await expect.poll(relative).toEqual(before);
    await page.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await aCard.getByTestId('bankroll-menu').click();
    await dialog(page).getByRole('button', { name: 'Arquivar bankroll', exact: true }).click();
    await expect.poll(async () => (await api.get(`/bankrolls/${a.id}`)).archived).toBe(true);
    await expect(aCard).toHaveCount(0);
    await page.getByTestId('toggle-archived').click();
    await page
      .getByTestId('archived-list')
      .getByRole('button', { name: `Editar ${a.name}` })
      .click();
    await dialog(page).getByRole('button', { name: 'Desarquivar bankroll' }).click();
    await expect.poll(async () => (await api.get(`/bankrolls/${a.id}`)).archived).toBe(false);
    await expect(aCard).toBeVisible();
  } finally {
    await api.delete(`/bankrolls/${a.id}`);
    await api.delete(`/bankrolls/${b.id}`);
  }
});

test('Balanços: gravar, editar e excluir pela lista', async ({ page, api }) => {
  const b = await api.bankroll();
  const name = `Balanço descartável ${uid()}`;
  try {
    await open(page, '/balancesheets', '[data-testid="add-sheet"]');
    await page.getByTestId('add-sheet').click();
    await dialog(page).getByTestId('sheet-name').fill(name);
    await dialog(page)
      .getByRole('checkbox', { name: `${b.name} (BRL)` })
      .check();
    await dialog(page).getByTestId('sheet-save').click();
    await expect(page).toHaveURL(/\/balancesheets\/\d+$/);
    await expect(page.getByTestId('sheet-title')).toHaveText(name);
    await open(page, '/balancesheets', '[data-testid="add-sheet"]');
    await page.getByRole('button', { name: `Opções de ${name}` }).click();
    await menuItem(page, 'Editar').click();
    await dialog(page).getByTestId('sheet-name').fill(`${name} editado`);
    await dialog(page).getByTestId('sheet-save').click();
    await page.getByRole('button', { name: `Opções de ${name} editado` }).click();
    await menuItem(page, 'Excluir').click();
    await dialog(page).getByTestId('confirm-action').click();
    await expect(page.getByRole('link', { name: `${name} editado` })).toHaveCount(0);
    expect(
      (await api.get('/balancesheets')).data.some((s: { name: string }) => s.name.startsWith(name)),
    ).toBe(false);
  } finally {
    await api.delete(`/bankrolls/${b.id}`);
  }
});

for (const kind of ['bookmakers', 'tipsters', 'categories', 'competitions', 'bet-types']) {
  test(`cadastro global ${kind}: gravação, edição e exclusão confirmadas na API`, async ({
    page,
    api,
  }) => {
    const name = `Cadastro descartável ${uid()}`;
    const get = async () =>
      (await api.get(`/${kind}`)).data.find((x: { name: string }) => x.name.startsWith(name));
    await open(page, `/configuration/${kind}`, '[data-testid="add-lookup"]');
    await page.getByTestId('add-lookup').click();
    await dialog(page).getByTestId('lookup-name').fill(name);
    if (kind === 'competitions')
      await dialog(page).getByTestId('lookup-sport').selectOption({ label: 'Futebol' });
    await dialog(page).getByTestId('lookup-save').click();
    await expect.poll(get).toMatchObject({ name });
    const openEdit = () =>
      kind === 'tipsters'
        ? page
            .getByTestId('lookup-cards')
            .getByTestId('lookup-edit')
            .filter({ hasText: name })
            .click()
        : page
            .getByTestId('lookup-table')
            .getByRole('row')
            .filter({ hasText: name })
            .getByTestId('lookup-edit')
            .click();
    await openEdit();
    await dialog(page).getByTestId('lookup-name').fill(`${name} editado`);
    await dialog(page).getByTestId('lookup-save').click();
    await expect.poll(get).toMatchObject({ name: `${name} editado` });
    if (kind === 'tipsters') {
      await openEdit();
      await dialog(page).getByTestId('lookup-delete').click();
    } else {
      await page
        .getByTestId('lookup-table')
        .getByRole('row')
        .filter({ hasText: name })
        .getByTestId('lookup-delete')
        .click();
    }
    await dialog(page).getByTestId('lookup-delete-confirm').click();
    await expect.poll(get).toBeUndefined();
  });
}
