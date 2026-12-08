import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { Api, BASE_SETTINGS, dialog, expect, open, test, toast } from './fixtures';

/**
 * Backup, apagar tudo e restaurar. É o ÚLTIMO arquivo da suíte (prefixo 99) porque apaga o banco
 * inteiro; os testes rodam em série e o último devolve os dados de demonstração e as preferências,
 * para o projeto "mobile" (que roda depois) encontrar tudo no lugar.
 */
const SHOTS = process.env.E2E_SCREENSHOTS_DIR
  ? resolve(process.env.E2E_SCREENSHOTS_DIR)
  : resolve(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'screenshots');
const ready = '[data-testid="set-language"]';

let jsonBackup = '';
let dbBackup = '';
let before = { bankrolls: 0, bets: 0 };
let names: string[] = [];

async function wipeViaUi(page: Page) {
  await page.getByTestId('wipe').click();
  await expect(dialog(page).getByRole('heading', { name: 'Apagar todos os dados?' })).toBeVisible();
  await page.getByTestId('confirm-action').click();
  await expect(dialog(page).getByRole('heading', { name: 'Confirmação final' })).toBeVisible();
  await page.getByTestId('confirm-type').fill('APAGAR TUDO');
  await page.getByTestId('confirm-action').click();
  await expect(toast(page, 'Todos os dados foram apagados.')).toBeVisible();
}

test.describe('Dados: backup, apagar tudo e restaurar', () => {
  test.describe.configure({ mode: 'serial' });

  test.afterAll(async ({ request }) => {
    // rede de segurança: se algo falhar no meio, devolve os dados a partir do backup JSON
    const api = new Api(request);
    const meta = await api.get('/meta');
    if (jsonBackup && meta.bets !== before.bets)
      await api.post('/restore', JSON.parse(readFileSync(jsonBackup, 'utf8')));
    await api.settings(BASE_SETTINGS);
  });

  test('backup JSON e backup do banco (.db) baixam arquivos válidos', async ({
    page,
    api,
  }, testInfo) => {
    before = await api.get('/meta');
    names = ((await api.get('/bankrolls')).data as { name: string }[]).map((b) => b.name).sort();
    expect(before.bets).toBeGreaterThanOrEqual(2000);
    await open(page, '/settings', ready);
    await expect(
      page.getByText(
        `${before.bankrolls} bankrolls e ${before.bets} ${before.bets === 1 ? 'aposta' : 'apostas'} neste banco local.`,
      ),
    ).toBeVisible();

    let wait = page.waitForEvent('download');
    await page.getByTestId('backup-json').click();
    let dl = await wait;
    expect(dl.suggestedFilename()).toMatch(/^stakeforge-backup-\d{4}-\d{2}-\d{2}\.json$/);
    jsonBackup = resolve(testInfo.project.outputDir, 'e2e-backup', 'backup.json');
    mkdirSync(dirname(jsonBackup), { recursive: true });
    await dl.saveAs(jsonBackup);
    const backup = JSON.parse(readFileSync(jsonBackup, 'utf8'));
    expect(backup.app).toBe('stakeforge');
    expect(typeof backup.exportedAt).toBe('string');
    expect(backup.tables.bankrolls).toHaveLength(before.bankrolls);
    expect(backup.tables.bets).toHaveLength(before.bets);
    expect(Object.keys(backup.tables)).toEqual(
      expect.arrayContaining(['sports', 'bookmakers', 'transactions', 'risings']),
    );

    wait = page.waitForEvent('download');
    await page.getByTestId('backup-db').click();
    dl = await wait;
    expect(dl.suggestedFilename()).toMatch(/^stakeforge(-\d{4}-\d{2}-\d{2})?\.db$/);
    dbBackup = resolve(testInfo.project.outputDir, 'e2e-backup', 'backup.db');
    await dl.saveAs(dbBackup);
    const db = readFileSync(dbBackup);
    expect(db.subarray(0, 15).toString('latin1')).toBe('SQLite format 3');
    expect(db.length).toBeGreaterThan(100_000);
  });

  test('apagar tudo exige as duas confirmações e a frase exata', async ({ page, api }) => {
    await open(page, '/settings', ready);
    // 1ª confirmação: cancelar não apaga
    await page.getByTestId('wipe').click();
    await expect(dialog(page)).toContainText(
      'Tudo o que está no banco local será removido permanentemente.',
    );
    await dialog(page).getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog(page)).toHaveCount(0);
    expect((await api.get('/meta')).bets).toBe(before.bets);

    // 2ª confirmação: o botão só libera com "APAGAR TUDO"
    await page.getByTestId('wipe').click();
    await page.getByTestId('confirm-action').click();
    await expect(dialog(page).getByRole('heading', { name: 'Confirmação final' })).toBeVisible();
    await expect(dialog(page)).toContainText('Digite APAGAR TUDO para confirmar.');
    const confirm = page.getByTestId('confirm-action');
    await expect(confirm).toHaveText('Apagar definitivamente');
    await expect(confirm).toBeDisabled();
    for (const wrong of ['apagar tudo', 'APAGAR', 'APAGAR TUDO!', 'DELETE']) {
      await page.getByTestId('confirm-type').fill(wrong);
      await expect(confirm).toBeDisabled();
    }
    // desistir na segunda etapa também não apaga
    await dialog(page).getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog(page)).toHaveCount(0);
    expect((await api.get('/meta')).bets).toBe(before.bets);

    // a API também exige a frase
    const refused = await page.request.post('/api/v1/data/wipe', { data: { confirm: 'sim' } });
    expect(refused.status()).toBe(400);
    expect((await api.get('/meta')).bets).toBe(before.bets);

    // agora de verdade
    await wipeViaUi(page);
    await expect(dialog(page)).toHaveCount(0);
    expect(await api.get('/meta')).toMatchObject({ bankrolls: 0, bets: 0 });
    await expect(page.getByText('0 bankrolls e 0 apostas neste banco local.')).toBeVisible();
    await expect(page.getByText('Nenhuma chave criada.')).toBeVisible();
    await expect(page.getByText('Nenhum webhook cadastrado.')).toBeVisible();
  });

  test('depois de apagar: estados vazios em todas as telas, com os esportes padrão recriados', async ({
    page,
    api,
  }) => {
    await api.settings(BASE_SETTINGS); // as preferências também foram zeradas
    await open(page, '/bankrolls', '[data-testid="add-bankroll-empty"]');
    await expect(page.getByText('Crie o seu primeiro bankroll')).toBeVisible();
    await expect(page.locator('[data-testid^="bankroll-card-"]')).toHaveCount(0);
    await expect(page.getByTestId('sidebar').getByTestId('nav-pinned')).toHaveCount(0);
    mkdirSync(SHOTS, { recursive: true });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: resolve(SHOTS, 'empty-state-bankrolls-dark-1440.png'),
      fullPage: true,
      animations: 'disabled',
    });
    await api.settings({ theme: 'light' });
    await page.reload();
    await expect(page.getByText('Crie o seu primeiro bankroll')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: resolve(SHOTS, 'empty-state-bankrolls-light-1440.png'),
      fullPage: true,
      animations: 'disabled',
    });
    await api.settings({ theme: 'dark' });

    await open(page, '/balancesheets', '[data-testid="add-sheet"]');
    await expect(page.getByText('Nenhum balanço ainda')).toBeVisible();
    await open(page, '/risings', '[data-testid="add-rising"]');
    await expect(page.getByText('Estratégias de progressão de valor')).toBeVisible();
    await open(page, '/configuration/bookmakers', '[data-testid="add-lookup"]');
    await expect(page.getByText('Nenhuma casa de apostas criada ainda.')).toBeVisible();
    await open(page, '/analyzer', '[data-testid="analyzer-select"]');
    await expect(page.getByTestId('analyzer-select').locator('option')).toHaveCount(1);
    await open(page, '/optimizer', '[data-testid="source-random"]');
    await page.getByTestId('source-bankroll').click();
    await expect(page.getByTestId('opt-bankroll').locator('option')).toHaveCount(1);
    // os esportes padrão voltam mesmo com o banco zerado
    await open(page, '/configuration/sports', '[data-testid="lookup-table"]');
    await expect(page.getByTestId('lookup-table')).toContainText('Futebol');

    // o botão do estado vazio cria o primeiro bankroll
    await open(page, '/bankrolls', '[data-testid="add-bankroll-empty"]');
    await page.getByTestId('add-bankroll-empty').click();
    await dialog(page).getByLabel('Nome').fill('Primeiro depois de apagar');
    await page.getByTestId('bankroll-save').click();
    await expect(page.getByTestId('bankroll-title')).toHaveText('Primeiro depois de apagar');
    expect((await api.get('/meta')).bankrolls).toBe(1);
  });

  test('restaurar o backup JSON substitui os dados atuais e traz tudo de volta', async ({
    page,
    api,
  }) => {
    await open(page, '/settings', ready);
    await page.getByTestId('restore-json-input').setInputFiles(jsonBackup);
    await expect(dialog(page).getByRole('heading', { name: 'Restaurar backup' })).toBeVisible();
    await expect(dialog(page)).toContainText(
      'Os dados atuais serão substituídos por "backup.json". Não dá para desfazer.',
    );
    // cancelar não mexe em nada
    await dialog(page).getByRole('button', { name: 'Cancelar' }).click();
    expect((await api.get('/meta')).bankrolls).toBe(1);

    await page.getByTestId('restore-json-input').setInputFiles(jsonBackup);
    await page.getByTestId('confirm-action').click();
    await expect(toast(page, 'Backup restaurado.')).toBeVisible();
    await expect(
      page.getByText(
        `${before.bankrolls} bankrolls e ${before.bets} ${before.bets === 1 ? 'aposta' : 'apostas'} neste banco local.`,
      ),
    ).toBeVisible();
    expect(await api.get('/meta')).toMatchObject(before);
    // exatamente os bankrolls de antes (o criado depois de apagar foi substituído)
    expect(
      ((await api.get('/bankrolls')).data as { name: string }[]).map((b) => b.name).sort(),
    ).toEqual(names);

    await open(page, '/bankrolls', '[data-testid^="bankroll-card-"]');
    await expect(
      page.getByTestId('bankroll-link').filter({ hasText: 'Futebol Valor' }),
    ).toBeVisible();
    await expect(
      page.getByTestId('bankroll-link').filter({ hasText: 'NBA & Tênis' }),
    ).toBeVisible();
    await expect(page.getByText('Primeiro depois de apagar')).toHaveCount(0);
    const demo = await api.firstBankroll('Futebol Valor');
    await open(page, `/bankroll/${demo.id}`, '[data-testid="bet-row"]');
    await expect(page.getByTestId('kpi-bets')).toContainText('1.400');
    await expect(page.getByTestId('pager-top-text')).toHaveText('1–50 de 1.400 apostas');
    // cadastros, transações e progressões também voltaram
    await open(page, '/configuration/bookmakers', '[data-testid="lookup-table"]');
    await expect(page.getByTestId('lookup-table')).toContainText('Pinnacle');
    await open(page, '/risings', '[data-testid^="rising-card-"]');
    await expect(page.getByRole('heading', { name: 'Alavancagem de fim de semana' })).toBeVisible();
    expect((await api.get(`/bankrolls/${demo.id}/transactions`)).total).toBe(2);
  });

  test('arquivo de backup inválido é recusado sem perder dados', async ({
    page,
    api,
    consoleGuard,
  }) => {
    consoleGuard.allow(/status of 4\d\d/);
    await open(page, '/settings', ready);
    await page.getByTestId('restore-json-input').setInputFiles({
      name: 'outro.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ app: 'outro-app', tables: {} })),
    });
    await page.getByTestId('confirm-action').click();
    await expect(page.getByTestId('toast-error')).toBeVisible();
    expect(await api.get('/meta')).toMatchObject(before);
  });

  test('restaurar o arquivo .db também devolve tudo', async ({ page, api }) => {
    await open(page, '/settings', ready);
    await wipeViaUi(page);
    expect(await api.get('/meta')).toMatchObject({ bankrolls: 0, bets: 0 });

    await page.locator('input[type="file"][accept=".db,.sqlite"]').setInputFiles(dbBackup);
    await expect(dialog(page)).toContainText('Os dados atuais serão substituídos por "backup.db".');
    await page.getByTestId('confirm-action').click();
    await expect(toast(page, 'Backup restaurado.')).toBeVisible();
    expect(await api.get('/meta')).toMatchObject(before);
    expect(
      ((await api.get('/bankrolls')).data as { name: string }[]).map((b) => b.name).sort(),
    ).toEqual(names);
    // as preferências vieram junto com o banco
    expect(await api.get('/settings')).toMatchObject({
      timeZone: 'America/Sao_Paulo',
      language: 'pt-BR',
      numberFormat: 'pt-BR',
    });
    await open(page, '/bankrolls', '[data-testid^="bankroll-card-"]');
    await expect(
      page.getByTestId('bankroll-link').filter({ hasText: 'Futebol Valor' }),
    ).toBeVisible();
  });
});
