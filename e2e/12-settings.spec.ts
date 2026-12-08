import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';
import {
  BASE_SETTINGS,
  dialog,
  expect,
  freezeTime,
  open,
  rowByTitle,
  test,
  toast,
  uid,
} from './fixtures';

const ready = '[data-testid="set-language"]';
const html = (page: Page) => page.locator('html');

interface Hit {
  event: string | undefined;
  signature: string | undefined;
  body: string;
}
/** Servidor HTTP local que recebe os webhooks durante o teste. */
async function hookServer(
  status = 200,
): Promise<{ url: string; hits: Hit[]; close: () => Promise<void> }> {
  const hits: Hit[] = [];
  const server: Server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      hits.push({
        event: req.headers['x-stakeforge-event'] as string | undefined,
        signature: req.headers['x-stakeforge-signature'] as string | undefined,
        body,
      });
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end('{"ok":true}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/hook`,
    hits,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

test.describe('Configurações', () => {
  // As preferências são globais (ficam no servidor): cada teste devolve o estado padrão.
  test.afterEach(async ({ api }) => {
    await api.settings(BASE_SETTINGS);
  });

  test('idioma: inglês e de volta para português', async ({ page }) => {
    await open(page, '/settings', ready);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Configurações');
    await expect(html(page)).toHaveAttribute('lang', 'pt-BR');
    const sidebar = page.getByTestId('sidebar');
    await expect(sidebar.getByTestId('nav-calculator')).toHaveText('Calculadoras');

    await page.getByTestId('set-language').selectOption('en');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
    await expect(html(page)).toHaveAttribute('lang', 'en');
    await expect(sidebar.getByTestId('nav-calculator')).toHaveText('Calculators');
    await expect(sidebar.getByTestId('nav-settings')).toHaveText('Settings');
    await expect(page.getByTestId('set-language')).toHaveValue('en');
    // vale para as outras telas e sobrevive ao recarregar (é uma preferência salva)
    await sidebar.getByTestId('nav-bankrolls').click();
    await expect(page.getByTestId('add-bankroll')).toHaveText('Add bankroll');
    await page.reload();
    await expect(page.getByTestId('add-bankroll')).toHaveText('Add bankroll');
    await expect(html(page)).toHaveAttribute('lang', 'en');

    await open(page, '/settings', ready);
    await page.getByTestId('set-language').selectOption('pt-BR');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Configurações');
    await expect(sidebar.getByTestId('nav-calculator')).toHaveText('Calculadoras');
    await expect(html(page)).toHaveAttribute('lang', 'pt-BR');
    await expect(page.getByTestId('set-language')).toHaveValue('pt-BR');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Configurações');
  });

  test('tema claro/escuro alterna a classe "dark" no <html>', async ({ page }) => {
    await open(page, '/settings', ready);
    await expect(html(page)).toHaveClass(/(^|\s)dark(\s|$)/);
    const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(await bg()).toBe('rgb(11, 16, 32)');

    await page.getByTestId('set-theme').selectOption('light');
    await expect(html(page)).not.toHaveClass(/(^|\s)dark(\s|$)/);
    await expect.poll(bg).toBe('rgb(244, 246, 250)');
    expect(await page.evaluate(() => localStorage.getItem('sf-theme'))).toBe('light');
    // recarregando continua claro
    await page.reload();
    await expect(page.locator(ready)).toBeVisible();
    await expect(html(page)).not.toHaveClass(/(^|\s)dark(\s|$)/);
    await expect(page.getByTestId('set-theme')).toHaveValue('light');

    await page.getByTestId('set-theme').selectOption('dark');
    await expect(html(page)).toHaveClass(/(^|\s)dark(\s|$)/);
    await expect.poll(bg).toBe('rgb(11, 16, 32)');
    expect(await page.evaluate(() => localStorage.getItem('sf-theme'))).toBe('dark');
  });

  test('formato das odds muda como as odds aparecem e como são digitadas', async ({
    page,
    api,
  }) => {
    await freezeTime(page);
    const b = await api.bankroll({ name: `Odds ${uid()}` });
    await api.bets(b.id, [
      { event: 'Dois e meio', stake: 10, odds: 2.5, placedAt: '2026-06-02T15:00:00.000Z' },
      { event: 'Um e meio', stake: 10, odds: 1.5, placedAt: '2026-06-01T15:00:00.000Z' },
    ]);
    const check = async (a: string, c: string) => {
      await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
      await expect(rowByTitle(page, 'Dois e meio').getByText(a, { exact: true })).toBeVisible();
      await expect(rowByTitle(page, 'Um e meio').getByText(c, { exact: true })).toBeVisible();
    };
    await check('2,50', '1,50');

    await open(page, '/settings', ready);
    await page.getByTestId('set-odds').selectOption('fractional');
    await expect(toast(page, 'Preferência salva.')).toBeVisible();
    await check('3/2', '1/2');

    await open(page, '/settings', ready);
    await page.getByTestId('set-odds').selectOption('american');
    await expect(toast(page, 'Preferência salva.')).toBeVisible();
    await check('+150', '-200');
    // o formulário passa a aceitar a odd no formato escolhido
    await page.getByTestId('add-bet').click();
    await expect(dialog(page)).toContainText('Formato: americana');
    await expect(page.getByTestId('bet-odds')).toHaveAttribute('placeholder', '-110');
    await page.getByTestId('bet-event').fill('Digitada em americana');
    await page.getByTestId('bet-odds').fill('+300');
    await page.getByTestId('bet-stake').fill('10');
    await page.getByTestId('toggle-details').click();
    await expect(page.getByTestId('potential-return')).toHaveValue('R$ 40,00'); // +300 = 4,00
    await page.getByTestId('bet-save').click();
    await expect(
      rowByTitle(page, 'Digitada em americana').getByText('+300', { exact: true }),
    ).toBeVisible();
    expect(
      ((await api.get(`/bankrolls/${b.id}/bets`)).data as { event: string; odds: number }[]).find(
        (x) => x.event === 'Digitada em americana',
      )!.odds,
    ).toBe(4);

    await open(page, '/settings', ready);
    await page.getByTestId('set-odds').selectOption('decimal');
    await expect(toast(page, 'Preferência salva.')).toBeVisible();
    await check('2,50', '1,50');
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('formato de número, formato de data e fuso horário', async ({ page, api }) => {
    const b = await api.bankroll({ name: `Formatos ${uid()}`, initialBankroll: 12345.5 });
    await api.bet(b.id, {
      event: 'Formato',
      stake: 1500,
      odds: 2,
      status: 'won',
      placedAt: '2026-06-10T15:00:00.000Z',
    });
    const row = async () => {
      await open(page, `/bankroll/${b.id}`, '[data-testid="bet-row"]');
      return rowByTitle(page, 'Formato');
    };
    await expect(await row()).toContainText('10/06/2026 12:00');
    await expect(page.getByTestId('kpi-profit')).toContainText('+R$ 1.500,00');

    await open(page, '/settings', ready);
    await page.getByTestId('set-number').selectOption('en-US');
    await expect(toast(page, 'Preferência salva.')).toBeVisible();
    await page.getByTestId('set-date').selectOption('yyyy-MM-dd');
    await expect(toast(page, 'Preferência salva.').last()).toBeVisible();
    await page.getByTestId('set-timezone').selectOption('UTC');
    await expect(page.getByTestId('set-timezone')).toHaveValue('UTC');
    await expect(await row()).toContainText('2026-06-10 15:00');
    await expect(page.getByTestId('kpi-profit')).toContainText('+R$ 1,500.00');
    await expect(page.getByText('BRL · Banca inicial R$ 12,345.50')).toBeVisible();

    await open(page, '/settings', ready);
    await page.getByTestId('set-date').selectOption('MM/dd/yyyy');
    await page.getByTestId('set-timezone').selectOption('Asia/Tokyo');
    await expect(page.getByTestId('set-timezone')).toHaveValue('Asia/Tokyo');
    await expect(await row()).toContainText('06/11/2026 00:00'); // 15:00Z = 00:00 do dia seguinte em Tóquio
    await api.delete(`/bankrolls/${b.id}`);
  });

  test('moeda padrão é a pré-selecionada ao criar um bankroll', async ({ page }) => {
    await open(page, '/settings', ready);
    await page.getByTestId('set-currency').selectOption('EUR');
    await expect(toast(page, 'Preferência salva.')).toBeVisible();
    await open(page, '/bankrolls', '[data-testid="add-bankroll"]');
    await page.getByTestId('add-bankroll').click();
    await expect(dialog(page).getByLabel('Moeda')).toHaveValue('EUR');
  });

  test('chave de API: o valor aparece uma única vez, funciona com o escopo dado e pode ser revogada', async ({
    page,
    request,
  }) => {
    const name = `Chave E2E ${uid()}`;
    await open(page, '/settings', ready);
    await page.getByTestId('add-api-key').click();
    await expect(page.getByTestId('api-key-save')).toBeDisabled();
    await page.getByTestId('api-key-name').fill(name);
    await page.getByTestId('api-key-save').click();

    // mostrada uma vez
    const dlg = dialog(page);
    await expect(dlg.getByRole('heading', { name: 'Chave criada' })).toBeVisible();
    await expect(dlg).toContainText('Copie agora: ela não será exibida novamente.');
    const key = await page.getByTestId('api-key-value').inputValue();
    expect(key).toMatch(/^sf_[A-Za-z0-9_-]{32}$/);
    await dlg.getByRole('button', { name: 'Concluir' }).click();
    await expect(dlg).toHaveCount(0);

    // na lista só o prefixo; o valor completo não está mais em lugar nenhum
    const item = page.getByTestId('api-keys').locator('li').filter({ hasText: name });
    await expect(item).toContainText(`${key.slice(0, 10)}…`);
    await expect(item).toContainText('read');
    await expect(item).not.toContainText('write');
    expect(await page.content()).not.toContain(key);
    await page.reload();
    await expect(item).toBeVisible();
    expect(await page.content()).not.toContain(key);
    const listed = await request.get('/api/v1/api-keys');
    expect(JSON.stringify(await listed.json())).not.toContain(key);

    // a chave funciona: leitura sim, escrita não (escopo read)
    const auth = { headers: { 'x-api-key': key } };
    expect((await request.get('/api/v1/meta', auth)).status()).toBe(200);
    const write = await request.post('/api/v1/sports', {
      ...auth,
      data: { name: `Não deve criar ${uid()}` },
    });
    expect(write.status()).toBe(403);
    expect(
      (
        await request.get('/api/v1/meta', { headers: { 'x-api-key': 'sf_chave-inventada' } })
      ).status(),
    ).toBe(401);
    // depois de usada, a lista mostra o último uso
    await page.reload();
    await expect(item).toContainText('último uso');

    // revogar
    await item.getByTestId('revoke-key').click();
    await expect(dialog(page)).toContainText(
      `Sistemas que usam "${name}" perderão acesso imediatamente.`,
    );
    await page.getByTestId('confirm-action').click();
    await expect(toast(page, 'Chave revogada.')).toBeVisible();
    await expect(item).toContainText('Revogada');
    await expect(item.getByTestId('revoke-key')).toHaveCount(0);
    expect((await request.get('/api/v1/meta', auth)).status()).toBe(401);
  });

  test('chave de API com escrita permite criar pela API', async ({ page, request, api }) => {
    const name = `Chave escrita ${uid()}`;
    await open(page, '/settings', ready);
    await page.getByTestId('add-api-key').click();
    await page.getByTestId('api-key-name').fill(name);
    await dialog(page).getByLabel('Permitir escrita (criar, editar e excluir)').check();
    await page.getByTestId('api-key-save').click();
    const key = await page.getByTestId('api-key-value').inputValue();
    await dialog(page).getByRole('button', { name: 'Concluir' }).click();
    await expect(
      page.getByTestId('api-keys').locator('li').filter({ hasText: name }),
    ).toContainText('read + write');
    const sport = `Via chave ${uid()}`;
    const res = await request.post('/api/v1/sports', {
      headers: { 'x-api-key': key },
      data: { name: sport },
    });
    expect(res.status()).toBe(201);
    await api.delete(`/sports/${(await res.json()).id}`);
  });

  test('webhook: criar apontando para um servidor local, "Testar" e log de entregas', async ({
    page,
    api,
  }) => {
    const hook = await hookServer();
    try {
      await open(page, '/settings', ready);
      await page.getByTestId('add-webhook').click();
      const dlg = dialog(page);
      await expect(dlg.getByRole('heading', { name: 'Novo webhook' })).toBeVisible();
      await expect(page.getByTestId('webhook-save')).toBeDisabled();
      await page.getByTestId('webhook-url').fill('não é url');
      await expect(page.getByTestId('webhook-save')).toBeDisabled();
      await page.getByTestId('webhook-url').fill(hook.url);
      await expect(dlg.getByRole('checkbox')).toHaveCount(5); // os 5 eventos
      // nenhum evento marcado = todos
      await page.getByTestId('webhook-save').click();
      await expect(toast(page, 'Webhook criado.')).toBeVisible();
      const item = page.getByTestId('webhooks').locator('li').filter({ hasText: hook.url });
      await expect(item).toContainText(
        'bet.created, bet.updated, bet.settled, bet.deleted, bankroll.updated',
      );
      await expect(item.getByLabel('Ativo')).toBeChecked();
      const saved = (
        (await api.get('/webhooks')).data as {
          id: number;
          url: string;
          secret: string;
          events: string[];
        }[]
      ).find((w) => w.url === hook.url)!;
      expect(saved.events).toHaveLength(5);

      // ---- Testar ----
      await item.getByTestId('webhook-test').click();
      await expect(toast(page, 'Teste entregue (200).')).toBeVisible();
      expect(hook.hits).toHaveLength(1);
      const ping = hook.hits[0]!;
      expect(ping.event).toBe('ping');
      expect(JSON.parse(ping.body)).toMatchObject({
        event: 'ping',
        data: { message: 'StakeForge' },
      });
      // assinatura HMAC-SHA256 do corpo com o segredo do webhook
      expect(ping.signature).toBe(
        'sha256=' + createHmac('sha256', saved.secret).update(ping.body).digest('hex'),
      );

      // ---- entregas ----
      await item.getByRole('button', { name: 'Entregas' }).click();
      await expect(dialog(page).getByRole('heading', { name: 'Entregas' })).toBeVisible();
      await expect(dialog(page)).toContainText(hook.url);
      const deliveries = page.getByTestId('deliveries').locator('li');
      await expect(deliveries).toHaveCount(1);
      await expect(deliveries.first()).toContainText('Sucesso');
      await expect(deliveries.first()).toContainText('ping');
      await expect(deliveries.first()).toContainText('tentativa 1');
      await expect(deliveries.first()).toContainText('200');
      await page.keyboard.press('Escape');

      // ---- um evento de verdade também chega (criar uma aposta) ----
      const b = await api.bankroll({ name: `Webhook ${uid()}` });
      const bet = await api.bet(b.id, { event: 'Dispara webhook', stake: 10 });
      await expect.poll(() => hook.hits.map((h) => h.event)).toContain('bet.created');
      const created = hook.hits.find((h) => h.event === 'bet.created')!;
      expect(JSON.parse(created.body).data).toMatchObject({ id: bet.id, event: 'Dispara webhook' });
      expect(created.signature).toBe(
        'sha256=' + createHmac('sha256', saved.secret).update(created.body).digest('hex'),
      );
      await page.reload();
      await item.getByRole('button', { name: 'Entregas' }).click();
      await expect(deliveries.filter({ hasText: 'bet.created' })).toHaveCount(1);
      await page.keyboard.press('Escape');

      // ---- desativado não recebe ----
      await item.getByLabel('Ativo').click(); // o estado só muda depois que o servidor confirma
      await expect(item.getByLabel('Ativo')).not.toBeChecked();
      await expect
        .poll(
          async () =>
            ((await api.get('/webhooks')).data as { id: number; active: boolean }[]).find(
              (w) => w.id === saved.id,
            )!.active,
        )
        .toBe(false);
      const before = hook.hits.length;
      await api.patch(`/bets/${bet.id}`, { status: 'won' });
      await api.delete(`/bankrolls/${b.id}`);
      await page.waitForTimeout(400);
      expect(hook.hits.length).toBe(before);

      // ---- excluir ----
      await item.getByRole('button', { name: 'Excluir webhook' }).click();
      await expect(dialog(page)).toContainText(`As entregas para ${hook.url} param imediatamente.`);
      await page.getByTestId('confirm-action').click();
      await expect(item).toHaveCount(0);
      expect(
        ((await api.get('/webhooks')).data as { id: number }[]).some((w) => w.id === saved.id),
      ).toBe(false);
    } finally {
      await hook.close();
    }
  });

  test('webhook que responde erro: "Testar" avisa a falha e o log registra', async ({
    page,
    api,
  }) => {
    const hook = await hookServer(500);
    try {
      await open(page, '/settings', ready);
      await page.getByTestId('add-webhook').click();
      await page.getByTestId('webhook-url').fill(hook.url);
      await dialog(page).getByLabel('bet.created').check(); // só um evento
      await page.getByTestId('webhook-save').click();
      const item = page.getByTestId('webhooks').locator('li').filter({ hasText: hook.url });
      await expect(item).toContainText('bet.created');
      await expect(item).not.toContainText('bet.deleted');

      await item.getByTestId('webhook-test').click();
      await expect(page.getByTestId('toast-error')).toHaveText(/Teste falhou: HTTP 500/);
      await item.getByRole('button', { name: 'Entregas' }).click();
      const deliveries = page.getByTestId('deliveries').locator('li');
      await expect(deliveries).toHaveCount(1);
      await expect(deliveries.first()).toContainText('Falha');
      await expect(deliveries.first()).toContainText('500');
      await expect(deliveries.first()).toContainText('HTTP 500');
      await page.keyboard.press('Escape');
      const id = ((await api.get('/webhooks')).data as { id: number; url: string }[]).find(
        (w) => w.url === hook.url,
      )!.id;
      await api.delete(`/webhooks/${id}`);
    } finally {
      await hook.close();
    }
  });

  test('link para a documentação da API e contagem do banco local', async ({
    page,
    api,
    request,
  }) => {
    const meta = await api.get('/meta');
    await open(page, '/settings', ready);
    await expect(
      page.getByText(
        `${meta.bankrolls} bankrolls e ${meta.bets} ${meta.bets === 1 ? 'aposta' : 'apostas'} neste banco local.`,
      ),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: '/api/docs' })).toHaveAttribute(
      'href',
      '/api/docs',
    );
    expect((await request.get('/api/openapi.json')).status()).toBe(200);
  });
});
