import type { Page } from '@playwright/test';
import {
  Api,
  betAction,
  dialog,
  expect,
  freezeTime,
  menuItem,
  open,
  rowByTitle,
  rows,
  test,
  toast,
  uid,
  startSelection,
} from './fixtures';

const form = (page: Page) => page.getByTestId('bet-form');
const alerts = (page: Page) => form(page).getByRole('alert');

async function fresh(page: Page, api: Api, name: string) {
  await freezeTime(page);
  return api.bankroll({ name: `${name} ${uid()}` });
}
async function openNewBet(page: Page) {
  await page.getByTestId('add-bet').click();
  await expect(form(page)).toBeVisible();
}

test.describe('Apostas: formulário', () => {
  test('aposta simples: validações, campos calculados ao digitar e unidades ↔ valor', async ({
    page,
    api,
  }) => {
    const b = await fresh(page, api, 'Simples'); // unidade = R$ 10
    await open(page, `/bankroll/${b.id}`, '[data-testid="bankroll-title"]');
    await openNewBet(page);
    await expect(dialog(page).getByRole('heading', { name: 'Adicionar aposta' })).toBeVisible();
    await expect(dialog(page)).toContainText(`${b.name} · BRL`);
    // datas vêm com o "agora" (12:00 de 15/06 em São Paulo)
    await expect(form(page).getByLabel('Data da aposta')).toHaveValue('2026-06-15T12:00');

    // obrigatórios
    await page.getByTestId('bet-save').click();
    await expect(alerts(page)).toHaveText(['Informe a odd.', 'Informe o valor apostado.']);
    await expect(page.getByTestId('bet-odds')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByTestId('bet-stake')).toHaveAttribute('aria-invalid', 'true');

    // odd > 1
    await page.getByTestId('bet-odds').fill('1');
    await expect(alerts(page).first()).toHaveText('A odd deve ser maior que 1.');
    await page.getByTestId('bet-odds').fill('0,5');
    await expect(alerts(page).first()).toHaveText('A odd deve ser maior que 1.');
    await page.getByTestId('bet-odds').fill('abc');
    await expect(alerts(page).first()).toHaveText('Odd inválida para o formato escolhido.');
    // valor > 0
    await page.getByTestId('bet-stake').fill('0');
    await expect(alerts(page).last()).toHaveText('O valor apostado deve ser maior que zero.');
    await page.getByTestId('bet-stake').fill('-3');
    await expect(alerts(page).last()).toHaveText('O valor apostado deve ser maior que zero.');
    // nada foi salvo
    await page.getByTestId('bet-save').click();
    await expect(form(page)).toBeVisible();
    expect((await api.get(`/bankrolls/${b.id}/bets`)).total).toBe(0);

    // campos calculados acompanham a digitação
    await page.getByTestId('toggle-details').click();
    await page.getByTestId('bet-odds').fill('2,5');
    await page.getByTestId('bet-stake').fill('40');
    await expect(alerts(page)).toHaveCount(0);
    await expect(page.getByTestId('potential-return')).toHaveValue('R$ 100,00');
    await expect(page.getByTestId('potential-profit')).toHaveValue('R$ 60,00');
    await expect(page.getByTestId('implied-probability')).toHaveValue('40,00%');
    await page.getByTestId('bet-odds').fill('3');
    await expect(page.getByTestId('potential-return')).toHaveValue('R$ 120,00');
    await expect(page.getByTestId('potential-profit')).toHaveValue('R$ 80,00');
    await page.getByTestId('bet-stake').fill('15,5');
    await expect(page.getByTestId('potential-return')).toHaveValue('R$ 46,50');
    await expect(page.getByTestId('potential-profit')).toHaveValue('R$ 31,00');

    // valor → unidades (1 unidade = R$ 10)
    await expect(dialog(page)).toContainText('1 unidade = R$ 10,00');
    await expect(page.getByTestId('bet-units')).toHaveValue('1.55');
    await page.getByTestId('bet-stake').fill('40');
    await expect(page.getByTestId('bet-units')).toHaveValue('4');
    // unidades → valor
    await page.getByTestId('bet-units').fill('2,5');
    await expect(page.getByTestId('bet-stake')).toHaveValue('25');
    await expect(page.getByTestId('potential-return')).toHaveValue('R$ 75,00');
    await page.getByTestId('bet-units').fill('');
    await expect(page.getByTestId('bet-stake')).toHaveValue('');
    await page.getByTestId('bet-units').fill('6');
    await expect(page.getByTestId('bet-stake')).toHaveValue('60');

    // EV: p = 50% @ 3,00 → +50%; lucro esperado = 60 × 0,5 = +30
    await page.getByTestId('bet-probability').fill('50');
    await expect(page.getByTestId('bet-ev')).toHaveValue('50,00%');
    await expect(page.getByTestId('expected-profit')).toHaveValue('+R$ 30,00');
    await page.getByTestId('bet-probability').fill('120');
    await page.getByTestId('bet-save').click();
    await expect(alerts(page)).toHaveText('Use uma probabilidade entre 0 e 100.');
    await page.getByTestId('bet-probability').fill('50');

    await page.getByTestId('bet-event').fill('Flamengo x Grêmio — Mais de 2,5');
    await page.getByTestId('bet-save').click();
    await expect(toast(page, 'Aposta adicionada.')).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);

    const row = rowByTitle(page, 'Flamengo x Grêmio — Mais de 2,5');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('15/06/2026 12:00');
    await expect(row).toContainText('3,00');
    await expect(row).toContainText('R$ 60,00');
    await expect(row).toContainText('R$ 180,00');
    await expect(row).toContainText('R$ 120,00');
    await expect(row).toContainText('Pendente');
    await expect(page.getByTestId('kpi-bets')).toHaveAttribute('title', '1 pendente');
    await expect(page.getByTestId('month-name')).toHaveText('Junho 2026');
    const saved = (await api.get(`/bankrolls/${b.id}/bets`)).data[0];
    expect(saved).toMatchObject({
      type: 'single',
      odds: 3,
      stake: 60,
      status: 'pending',
      probability: 50,
      placedAt: '2026-06-15T15:00:00.000Z',
    });
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('múltipla combina as seleções e não salva ao mudar de formato', async ({ page, api }) => {
    const b = await fresh(page, api, 'Múltipla');
    try {
      await open(page, `/bankroll/${b.id}`, '[data-testid="bankroll-title"]');
      await openNewBet(page);
      await page.getByTestId('bet-event').fill('Primeira aposta');
      await page.getByTestId('bet-odds').fill('2');
      await page.getByTestId('bet-stake').fill('10');
      await page.getByTestId('add-selection').click();
      await form(page).getByRole('radio', { name: 'Simples x2', exact: true }).click();
      await form(page).getByRole('radio', { name: 'Múltipla', exact: true }).click();
      expect((await api.get(`/bankrolls/${b.id}/bets`)).total).toBe(0);
      await page.getByTestId('bet-save').click();
      await expect(page.getByText('Campo obrigatório', { exact: true })).toBeVisible();
      await form(page).getByLabel('Evento da seleção 2').fill('Segunda aposta');
      await page.getByTestId('selection-1-odds').fill('1,5');

      await page.getByTestId('add-selection').click();
      await form(page).getByRole('button', { name: 'Remover seleção 3' }).click();
      await expect(page.getByTestId('selection-2')).toHaveCount(0);
      await page.getByTestId('add-selection').click();
      await form(page).getByLabel('Evento da seleção 3').fill('Terceira aposta');
      await page.getByTestId('selection-2-odds').fill('1,8');
      await page.getByTestId('toggle-options').click();
      await form(page).getByLabel('Título global da aposta').fill('Tripla de sábado');
      await page.getByTestId('bet-save').click();
      const row = rowByTitle(page, 'Tripla de sábado');
      await expect(row).toContainText('5,400');
      await expect(row).toContainText('R$ 54,00');
      const saved = (await api.get(`/bankrolls/${b.id}/bets`)).data[0];
      expect(saved).toMatchObject({ type: 'multiple', odds: 5.4, stake: 10 });
      expect(saved.selections.map((s: { odds: number }) => s.odds)).toEqual([2, 1.5, 1.8]);
    } finally {
      await api.delete(`/bankrolls/${b.id}`);
    }
  });

  test('sistema de quatro seleções grava a unidade multiplicada pelo número de combinações', async ({
    page,
    api,
  }) => {
    const b = await fresh(page, api, 'Sistema');
    try {
      await open(page, `/bankroll/${b.id}`, '[data-testid="bankroll-title"]');
      await openNewBet(page);
      await page.getByTestId('bet-odds').fill('2');
      for (const [i, o] of ['3', '4', '5'].entries()) {
        await page.getByTestId('add-selection').click();
        await page.getByTestId(`selection-${i + 1}-odds`).fill(o);
      }
      await form(page).getByRole('radio', { name: 'Sistema', exact: true }).click();
      await expect(form(page).getByRole('button', { name: '2/4', exact: true })).toBeVisible();
      await form(page).getByRole('button', { name: '3/4', exact: true }).click();
      await page.getByTestId('system-stake-3/4').fill('7,50');
      await page.getByTestId('bet-save').click();
      await expect(rowByTitle(page, 'Sistema 4 Apostas')).toContainText('R$ 30,00');
      const saved = (await api.get(`/bankrolls/${b.id}/bets`)).data[0];
      expect(saved).toMatchObject({
        type: 'system',
        systemSizes: [3],
        systemLabel: '3/4',
        stake: 30,
      });
      expect(saved.selections).toHaveLength(4);
    } finally {
      await api.delete(`/bankrolls/${b.id}`);
    }
  });

  test('"Criar novo…" inline em um cadastro cria e já seleciona o item', async ({ page, api }) => {
    const b = await fresh(page, api, 'Inline');
    const name = `Casa inline ${uid()}`;
    await open(page, `/bankroll/${b.id}`, '[data-testid="bankroll-title"]');
    await openNewBet(page);
    await page.getByTestId('select-bookmakers').selectOption('__new__');
    await expect(page.getByTestId('new-bookmakers-name')).toBeFocused();
    await expect(page.getByTestId('new-bookmakers-save')).toBeDisabled();
    // cancelar volta para o select
    await form(page).getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.getByTestId('select-bookmakers')).toBeVisible();

    await page.getByTestId('select-bookmakers').selectOption('__new__');
    await page.getByTestId('new-bookmakers-name').fill(name);
    await page.getByTestId('new-bookmakers-save').click();
    const select = page.getByTestId('select-bookmakers');
    await expect(select).toBeVisible();
    await expect(select.locator('option:checked')).toHaveText(name);

    // também com Enter, em outro cadastro
    const tipster = `Tipster inline ${uid()}`;
    await page.getByTestId('select-tipsters').selectOption('__new__');
    await page.getByTestId('new-tipsters-name').fill(tipster);
    await page.getByTestId('new-tipsters-name').press('Enter');
    await expect(page.getByTestId('select-tipsters').locator('option:checked')).toHaveText(tipster);
    await expect(form(page)).toBeVisible(); // Enter não enviou o formulário da aposta

    await page.getByTestId('bet-event').fill('Com casa nova');
    await page.getByTestId('bet-odds').fill('2');
    await page.getByTestId('bet-stake').fill('10');
    await page.getByTestId('bet-save').click();
    await expect(toast(page, 'Aposta adicionada.')).toBeVisible();
    await expect(rowByTitle(page, 'Com casa nova')).toContainText(name);
    const saved = (await api.get(`/bankrolls/${b.id}/bets`)).data[0];
    const bookmakers = (await api.get('/bookmakers')).data as { id: number; name: string }[];
    expect(bookmakers.find((x) => x.id === saved.bookmakerId)?.name).toBe(name);
    expect(saved.tipsterId).not.toBeNull();
    await api.delete(`/bankrolls/${b.id}`);
    await api.delete(`/bookmakers/${saved.bookmakerId}`);
    await api.delete(`/tipsters/${saved.tipsterId}`);
  });

  test('aposta já liquidada como cashout exige o valor recebido', async ({ page, api }) => {
    const b = await fresh(page, api, 'Cashout form');
    await open(page, `/bankroll/${b.id}`, '[data-testid="bankroll-title"]');
    await openNewBet(page);
    await page.getByTestId('bet-event').fill('Encerrada antes');
    await page.getByTestId('bet-odds').fill('2');
    await page.getByTestId('bet-stake').fill('100');
    await page.getByTestId('bet-status').selectOption('cashout');
    await page.getByTestId('bet-save').click();
    await expect(alerts(page)).toHaveText('Informe o valor recebido no cashout.');
    await page.getByTestId('bet-cashout').fill('130');
    await page.getByTestId('bet-save').click();
    await expect(toast(page, 'Aposta adicionada.')).toBeVisible();
    await expect(rowByTitle(page, 'Encerrada antes')).toContainText('+R$ 30,00');
    await expect(page.getByTestId('kpi-profit')).toContainText('+R$ 30,00');
    await api.delete(`/bankrolls/${b.id}`);
  });
});

test.describe('Apostas: ações da linha', () => {
  test('o menu da linha lista todas as ações', async ({ page, api }) => {
    const b = await fresh(page, api, 'Menu');
    await api.bet(b.id, { event: 'Única', stake: 10 });
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    await rowByTitle(page, 'Única').getByTestId('bet-menu').click();
    for (const item of ['Editar', 'Edição em massa', 'Copiar', 'Remover'])
      await expect(menuItem(page, item)).toBeVisible();
    await page.keyboard.press('Escape');
    // os status ficam na faixa da linha
    await rowByTitle(page, 'Única').getByTestId('row-status').click();
    for (const s of [
      'pending',
      'won',
      'lost',
      'void',
      'half_won',
      'half_lost',
      'cashout',
      'cancelled',
    ])
      await expect(page.getByTestId(`status-${s}`)).toBeVisible();
    await page.keyboard.press('Escape');
    // clicar na aposta abre o painel dela, com editar/copiar/remover
    await rowByTitle(page, 'Única').getByTestId('bet-title').click();
    await expect(page.getByTestId('bet-detail')).toBeVisible();
    await page.getByTestId('detail-edit').click();
    await expect(page.getByTestId('bet-event')).toHaveValue('Única');
    await page.keyboard.press('Escape');
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('editar altera os dados e recalcula KPIs', async ({ page, api }) => {
    const b = await fresh(page, api, 'Editar aposta');
    await api.bet(b.id, { event: 'Original', stake: 100, odds: 2, status: 'won' });
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    await expect(page.getByTestId('kpi-profit')).toContainText('+R$ 100,00');
    await betAction(page, 'Original', 'Editar');
    await expect(dialog(page).getByRole('heading', { name: 'Editar aposta' })).toBeVisible();
    await expect(page.getByTestId('bet-event')).toHaveValue('Original');
    await expect(page.getByTestId('bet-odds')).toHaveValue('2');
    await expect(page.getByTestId('bet-stake')).toHaveValue('100');
    await expect(page.getByTestId('bet-status')).toHaveValue('won');
    await expect(form(page).getByLabel('Data da aposta')).toHaveValue('2026-06-10T12:00');

    await page.getByTestId('bet-event').fill('Editada');
    await page.getByTestId('bet-odds').fill('3,5');
    await page.getByTestId('bet-stake').fill('40');
    await page.getByTestId('bet-save').click();
    await expect(toast(page, 'Aposta atualizada.')).toBeVisible();
    await expect(rows(page)).toHaveCount(1);
    const row = rowByTitle(page, 'Editada');
    await expect(row).toContainText('3,50');
    await expect(row).toContainText('+R$ 100,00'); // 40 × 2,5
    await expect(page.getByTestId('kpi-profit')).toContainText('Apostado: R$ 40,00');
    await expect(page.getByTestId('kpi-roi')).toContainText('250,00%');
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('copiar abre o formulário preenchido e cria uma segunda aposta', async ({ page, api }) => {
    const b = await fresh(page, api, 'Copiar aposta');
    await api.bet(b.id, {
      event: 'Modelo',
      stake: 20,
      odds: 1.9,
      status: 'won',
      comment: 'nota original',
    });
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    await betAction(page, 'Modelo', 'Copiar');
    await expect(dialog(page).getByRole('heading', { name: 'Copiar aposta' })).toBeVisible();
    await expect(page.getByTestId('bet-event')).toHaveValue('Modelo');
    await expect(page.getByTestId('bet-odds')).toHaveValue('1.9');
    await expect(page.getByTestId('bet-stake')).toHaveValue('20');
    await expect(form(page).getByLabel('Comentário')).toHaveValue('nota original');
    // a cópia usa a data de agora, não a da original
    await expect(form(page).getByLabel('Data da aposta')).toHaveValue('2026-06-15T12:00');
    await page.getByTestId('bet-save').click();
    await expect(toast(page, 'Aposta adicionada.')).toBeVisible();
    await expect(rowByTitle(page, 'Modelo')).toHaveCount(2);
    await expect(page.getByTestId('kpi-bets')).toContainText('2');
    const all = (await api.get(`/bankrolls/${b.id}/bets`)).data as {
      placedAt: string;
      id: number;
    }[];
    expect(new Set(all.map((x) => x.id)).size).toBe(2);
    expect(all.map((x) => x.placedAt).sort()).toEqual([
      '2026-06-10T15:00:00.000Z',
      '2026-06-15T15:00:00.000Z',
    ]);
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('liquidação rápida Ganha/Perdida/Reembolsada/Cashout atualiza KPIs e o total do mês', async ({
    page,
    api,
  }) => {
    const b = await fresh(page, api, 'Liquidar');
    await api.bets(b.id, [
      { event: 'A', stake: 100, odds: 2, placedAt: '2026-06-01T15:00:00.000Z' },
      { event: 'B', stake: 100, odds: 2, placedAt: '2026-06-02T15:00:00.000Z' },
      { event: 'C', stake: 100, odds: 2, placedAt: '2026-06-03T15:00:00.000Z' },
      { event: 'D', stake: 100, odds: 2, placedAt: '2026-06-04T15:00:00.000Z' },
    ]);
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    const profit = page.getByTestId('kpi-profit');
    const month = page.getByTestId('month-total');
    const prog = page.getByTestId('kpi-progression');
    const capital = (value: number) =>
      expect
        .poll(async () => (await api.get(`/bankrolls/${b.id}/stats`)).currentCapital)
        .toBe(value);
    await expect(profit).toContainText('R$ 0,00');
    await expect(month).toHaveText('R$ 0,00');
    await expect(page.getByTestId('kpi-bets')).toHaveAttribute('title', '4 pendentes');
    await capital(600); // 1000 − 400 em curso

    // Ganha: +100
    await betAction(page, 'A', 'Ganha');
    await expect(toast(page, 'Aposta liquidada: Ganha.')).toBeVisible();
    await expect(rowByTitle(page, 'A')).toContainText('Ganha');
    await expect(rowByTitle(page, 'A')).toContainText('+R$ 100,00');
    await expect(profit).toContainText('+R$ 100,00');
    await expect(month).toHaveText('+R$ 100,00');
    await expect(page.getByTestId('kpi-roi')).toContainText('100,00%');
    await expect(prog).toContainText('10,00%');
    await capital(800); // 1000 + 100 − 300
    await expect(page.getByTestId('kpi-bets')).toHaveAttribute('title', '3 pendentes');

    // Perdida: −100 → lucro 0
    await betAction(page, 'B', 'Perdida');
    await expect(toast(page, 'Aposta liquidada: Perdida.')).toBeVisible();
    await expect(rowByTitle(page, 'B')).toContainText('−R$ 100,00');
    await expect(profit).toContainText('R$ 0,00');
    await expect(month).toHaveText('R$ 0,00');
    await expect(page.getByTestId('kpi-roi')).toContainText('0,00%');
    await capital(800); // 1000 + 0 − 200

    // Reembolsada: não mexe no lucro, devolve o valor ao capital
    await betAction(page, 'C', 'Reembolsada');
    await expect(toast(page, 'Aposta liquidada: Reembolsada.')).toBeVisible();
    await expect(rowByTitle(page, 'C')).toContainText('Reembolsada');
    await expect(profit).toContainText('R$ 0,00');
    await expect(profit).not.toContainText('+');
    await expect(month).toHaveText('R$ 0,00');
    await capital(900); // 1000 + 0 − 100
    await expect(page.getByTestId('kpi-bets')).toHaveAttribute('title', '1 pendente');

    // Cashout de 150 sobre 100 → +50
    await betAction(page, 'D', 'Cashout');
    await expect(page.getByTestId('status-save')).toBeDisabled();
    await page.getByTestId('cashout-value').fill('150');
    await page.getByTestId('status-save').click();
    await expect(toast(page, 'Aposta liquidada: Cashout.')).toBeVisible();
    await expect(rowByTitle(page, 'D')).toContainText('Cashout');
    await expect(rowByTitle(page, 'D')).toContainText('+R$ 50,00');
    await expect(profit).toContainText('+R$ 50,00');
    await expect(month).toHaveText('+R$ 50,00');
    await expect(prog).toContainText('5,00%');
    await capital(1050);
    await expect(page.getByTestId('kpi-bets')).not.toHaveAttribute('title', /pendente/);

    // Voltar para pendente desfaz o lucro da aposta A
    await betAction(page, 'A', 'Pendente');
    await expect(rowByTitle(page, 'A')).toContainText('Pendente');
    await expect(profit).toContainText('−R$ 50,00'); // −100 + 50
    await expect(month).toHaveText('−R$ 50,00');
    await capital(850); // 1000 − 50 − 100 em curso
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('remover aposta pede confirmação e atualiza a contagem', async ({ page, api }) => {
    const b = await fresh(page, api, 'Remover aposta');
    await api.bets(b.id, [
      { event: 'Fica', stake: 10, status: 'won' },
      { event: 'Sai', stake: 50, status: 'lost' },
    ]);
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    await expect(page.getByTestId('kpi-profit')).toContainText('−R$ 40,00');
    await betAction(page, 'Sai', 'Remover');
    await expect(dialog(page)).toContainText('A aposta "Sai" será apagada. Não dá para desfazer.');
    await dialog(page).getByRole('button', { name: 'Cancelar' }).click();
    await expect(rows(page)).toHaveCount(2);
    await betAction(page, 'Sai', 'Remover');
    await page.getByTestId('confirm-action').click();
    await expect(toast(page, 'Aposta removida.')).toBeVisible();
    await expect(rows(page)).toHaveCount(1);
    await expect(rowByTitle(page, 'Sai')).toHaveCount(0);
    await expect(page.getByTestId('kpi-profit')).toContainText('+R$ 10,00');
    await expect(page.getByTestId('pager-top')).toHaveCount(0); // uma página só
    await api.delete(`/bankrolls/${b.id}`);
  });
});

test.describe('Apostas: seleção em massa', () => {
  async function setup(page: Page, api: Api) {
    const b = await fresh(page, api, 'Massa');
    await api.bets(
      b.id,
      ['M1', 'M2', 'M3', 'M4', 'M5'].map((event, i) => ({
        event,
        stake: 10,
        odds: 2,
        placedAt: `2026-06-0${i + 1}T15:00:00.000Z`,
      })),
    );
    await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
    return b;
  }
  const check = (page: Page, title: string) => rowByTitle(page, title).getByTestId('bet-select');

  test('selecionar, liquidar em massa e sair da seleção', async ({ page, api }) => {
    const b = await setup(page, api);
    await expect(page.getByTestId('bulk-bar')).toHaveCount(0);
    await startSelection(page);
    await expect(page.getByTestId('bulk-count')).toHaveText('0 selecionadas');
    for (const id of ['bulk-won', 'bulk-lost', 'bulk-void', 'bulk-edit', 'bulk-delete'])
      await expect(page.getByTestId(id)).toBeDisabled();

    await check(page, 'M1').check();
    await check(page, 'M2').check();
    await expect(page.getByTestId('bulk-count')).toHaveText('2 selecionadas');
    await check(page, 'M2').uncheck();
    await expect(page.getByTestId('bulk-count')).toHaveText('1 selecionada');
    await check(page, 'M2').check();

    await page.getByTestId('bulk-won').click();
    await expect(toast(page, '2 apostas atualizadas.')).toBeVisible();
    await expect(page.getByTestId('bulk-bar')).toHaveCount(0); // sai do modo seleção
    await expect(rowByTitle(page, 'M1')).toContainText('Ganha');
    await expect(rowByTitle(page, 'M2')).toContainText('Ganha');
    await expect(rowByTitle(page, 'M3')).toContainText('Pendente');
    await expect(page.getByTestId('kpi-profit')).toContainText('+R$ 20,00');
    await expect(page.getByTestId('month-total')).toHaveText('+R$ 20,00');

    // "Selecionar página" + Perdida
    await startSelection(page);
    await page.getByTestId('bulk-all').click();
    await expect(page.getByTestId('bulk-count')).toHaveText('5 selecionadas');
    await check(page, 'M1').uncheck();
    await check(page, 'M2').uncheck();
    await check(page, 'M5').uncheck();
    await page.getByTestId('bulk-lost').click();
    await expect(rowByTitle(page, 'M3')).toContainText('Perdida');
    await expect(rowByTitle(page, 'M4')).toContainText('Perdida');
    await expect(page.getByTestId('kpi-profit')).toContainText('R$ 0,00');
    await expect(page.getByTestId('kpi-profit')).not.toContainText('+');

    // Reembolsada em uma só
    await startSelection(page);
    await check(page, 'M5').check();
    await page.getByTestId('bulk-void').click();
    await expect(rowByTitle(page, 'M5')).toContainText('Reembolsada');

    // "Sair da seleção" limpa os checkboxes
    await startSelection(page);
    await check(page, 'M1').check();
    await page.getByTestId('toggle-select').click();
    await expect(page.getByTestId('bet-select')).toHaveCount(0);
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('edição em massa altera só os campos preenchidos', async ({ page, api }) => {
    const tipster = await api.lookup('tipsters', `Tipster massa ${uid()}`);
    const b = await setup(page, api);
    // entra pelo menu da linha: "Edição em massa" já seleciona a aposta
    await betAction(page, 'M3', 'Edição em massa');
    await expect(page.getByTestId('bulk-count')).toHaveText('1 selecionada');
    await expect(check(page, 'M3')).toBeChecked();
    await check(page, 'M4').check();
    await page.getByTestId('bulk-edit').click();
    await expect(dialog(page)).toContainText(
      'Só os campos preenchidos são alterados nas 2 apostas selecionadas.',
    );
    await expect(page.getByTestId('bulk-edit-save')).toBeDisabled();
    await page.getByTestId('bulk-stake').fill('35');
    await page.getByTestId('bulk-comment').fill('ajuste em massa');
    await page.getByTestId('bulk-tipsterId').selectOption({ label: tipster.name });
    await page.getByTestId('bulk-edit-save').click();
    await expect(toast(page, '2 apostas atualizadas.')).toBeVisible();
    await expect(rowByTitle(page, 'M3')).toContainText('R$ 35,00');
    await expect(rowByTitle(page, 'M4')).toContainText('R$ 35,00');
    await expect(rowByTitle(page, 'M2')).toContainText('R$ 10,00');
    const all = (await api.get(`/bankrolls/${b.id}/bets`)).data as {
      event: string;
      stake: number;
      comment: string | null;
      tipsterId: number | null;
      odds: number;
    }[];
    for (const bet of all) {
      const touched = ['M3', 'M4'].includes(bet.event);
      expect(bet.stake, bet.event).toBe(touched ? 35 : 10);
      expect(bet.comment, bet.event).toBe(touched ? 'ajuste em massa' : null);
      expect(bet.tipsterId, bet.event).toBe(touched ? tipster.id : null);
      expect(bet.odds, bet.event).toBe(2); // campo não preenchido fica como estava
    }
    await api.delete(`/bankrolls/${b.id}`);
    await api.delete(`/tipsters/${tipster.id}`);
  });

  test('remoção em massa pede confirmação', async ({ page, api }) => {
    const b = await setup(page, api);
    await startSelection(page);
    await check(page, 'M1').check();
    await check(page, 'M3').check();
    await check(page, 'M5').check();
    await page.getByTestId('bulk-delete').click();
    await expect(dialog(page)).toContainText('3 apostas serão apagadas. Não dá para desfazer.');
    await expect(page.getByTestId('confirm-action')).toHaveText('Remover 3 apostas');
    await dialog(page).getByRole('button', { name: 'Cancelar' }).click();
    await expect(rows(page)).toHaveCount(5);
    await page.getByTestId('bulk-delete').click();
    await page.getByTestId('confirm-action').click();
    await expect(toast(page, '3 apostas removidas.')).toBeVisible();
    await expect(page.getByTestId('bet-title')).toHaveText(['M4', 'M2']);
    await expect(page.getByTestId('kpi-bets')).toContainText('0'); // as restantes seguem pendentes
    await expect(page.getByTestId('bulk-bar')).toHaveCount(0);
    await api.delete(`/bankrolls/${b.id}`);
  });
});
