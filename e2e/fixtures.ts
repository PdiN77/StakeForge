import {
  test as base,
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const screenshotsDir = process.env.E2E_SCREENSHOTS_DIR
  ? resolve(process.env.E2E_SCREENSHOTS_DIR)
  : fileURLToPath(new URL('../test-results/screenshots', import.meta.url));

/** "Agora" fixo do navegador nos testes que dependem de data (meio-dia em São Paulo). */
export const NOW = '2026-06-15T15:00:00.000Z';

export const BASE_SETTINGS = {
  language: 'pt-BR',
  timeZone: 'America/Sao_Paulo',
  oddsFormat: 'decimal',
  defaultCurrency: 'BRL',
  theme: 'dark',
  dateFormat: 'dd/MM/yyyy',
  numberFormat: 'pt-BR',
  voidBreaksStreak: false,
} as const;

let seq = 0;
/** Sufixo único para nomes criados nos testes. */
export const uid = (): string => `${Date.now().toString(36)}${(seq++).toString(36)}`;

export interface BetSeed {
  event?: string;
  odds?: number;
  stake: number;
  status?: 'pending' | 'won' | 'lost' | 'void' | 'half_won' | 'half_lost' | 'cashout' | 'cancelled';
  placedAt?: string;
  [k: string]: unknown;
}

/** Acesso direto à API REST (localhost dispensa chave) para preparar dados. */
export class Api {
  constructor(private request: APIRequestContext) {}

  private async send<T>(
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    data?: unknown,
  ): Promise<T> {
    const res = await this.request[method](
      `/api/v1${path}`,
      data === undefined ? undefined : { data },
    );
    if (!res.ok())
      throw new Error(`${method.toUpperCase()} ${path} → ${res.status()} ${await res.text()}`);
    if (res.status() === 204) return undefined as T;
    return (await res.json()) as T;
  }
  get = <T = any>(path: string) => this.send<T>('get', path);
  post = <T = any>(path: string, data: unknown = {}) => this.send<T>('post', path, data);
  patch = <T = any>(path: string, data: unknown) => this.send<T>('patch', path, data);
  delete = (path: string) => this.send<void>('delete', path);

  bankroll(
    input: {
      name?: string;
      currency?: string;
      initialBankroll?: number;
      unitValue?: number;
      stakeLimitPct?: number | null;
    } = {},
  ) {
    return this.post<{ id: number; name: string; currency: string }>('/bankrolls', {
      name: input.name ?? `E2E ${uid()}`,
      currency: input.currency ?? 'BRL',
      initialBankroll: input.initialBankroll ?? 1000,
      unitMode: 'fixed',
      unitValue: input.unitValue ?? 10,
      stakeLimitPct: input.stakeLimitPct ?? null,
      startDate: '2026-01-01T03:00:00.000Z',
    });
  }
  bet(bankrollId: number, bet: BetSeed) {
    return this.post<{ id: number }>(`/bankrolls/${bankrollId}/bets`, {
      odds: 2,
      placedAt: '2026-06-10T15:00:00.000Z',
      ...bet,
    });
  }
  async bets(bankrollId: number, bets: BetSeed[]) {
    const res = await this.post<{ data: { id: number }[] }>('/bets/bulk', {
      action: 'create',
      bets: bets.map((b) => ({ odds: 2, placedAt: '2026-06-10T15:00:00.000Z', ...b, bankrollId })),
    });
    return res.data;
  }
  lookup(kind: string, name: string, extra: Record<string, unknown> = {}) {
    return this.post<{ id: number; name: string }>(`/${kind}`, { name, ...extra });
  }
  settings(patch: Record<string, unknown>) {
    return this.patch('/settings', patch);
  }
  async firstBankroll(name = 'Futebol Valor') {
    const list = await this.get<{ data: { id: number; name: string; currency: string }[] }>(
      '/bankrolls',
    );
    const hit = list.data.find((b) => b.name === name) ?? list.data[0];
    if (!hit) throw new Error('Nenhum bankroll no banco E2E.');
    return hit;
  }
}

export interface ConsoleGuard {
  errors: string[];
  /** Erros esperados neste teste (ex.: "Failed to load resource … 409" ao provocar um conflito). */
  allow: (pattern: RegExp) => void;
}

/**
 * `test` da suíte: todo teste falha se a página emitir console.error ou exceção não tratada
 * (fixture automática), e ganha `api` para preparar dados.
 */
export const test = base.extend<{ consoleGuard: ConsoleGuard; api: Api }>({
  api: async ({ request }, use) => {
    await use(new Api(request));
  },
  consoleGuard: [
    async ({ page }, use) => {
      const errors: string[] = [];
      const allowed: RegExp[] = [];
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(`console.error: ${m.text()} @ ${m.location().url}`);
      });
      page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
      await use({ errors, allow: (p) => allowed.push(p) });
      const unexpected = errors.filter((e) => !allowed.some((p) => p.test(e)));
      expect(unexpected, 'erros de console / exceções na página').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** Rotas principais (as dinâmicas recebem o id do bankroll de demonstração). */
export function mainRoutes(bankrollId: number): { name: string; path: string; ready: string }[] {
  return [
    { name: 'bankrolls', path: '/bankrolls', ready: '[data-testid^="bankroll-card-"]' },
    { name: 'bankroll-detail', path: `/bankroll/${bankrollId}`, ready: '[data-testid="bet-row"]' },
    { name: 'analyzer', path: `/analyzer/${bankrollId}`, ready: '[data-testid="table-status"]' },
    { name: 'optimizer', path: '/optimizer', ready: '[data-testid="source-random"]' },
    { name: 'balancesheets', path: '/balancesheets', ready: '[data-testid="add-sheet"]' },
    {
      name: 'configuration',
      path: '/configuration/bookmakers',
      ready: '[data-testid="lookup-table"]',
    },
    { name: 'risings', path: '/risings', ready: '[data-testid^="rising-card-"]' },
    { name: 'calculators', path: '/calculator', ready: '[data-testid="calc-dutching"]' },
    { name: 'settings', path: '/settings', ready: '[data-testid="set-language"]' },
  ];
}

/** Abre uma rota e espera o conteúdo real (sem skeletons). */
export async function open(page: Page, path: string, ready?: string): Promise<void> {
  await page.goto(path);
  if (ready) await expect(page.locator(ready).first()).toBeVisible();
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
}

export const freezeTime = (page: Page) => page.clock.setFixedTime(new Date(NOW));

/** Item do menu suspenso (Radix) aberto no momento. */
export const menuItem = (page: Page, name: string | RegExp): Locator =>
  page.getByRole('menuitem', { name, exact: typeof name === 'string' });

export const toast = (page: Page, text: string | RegExp): Locator =>
  page.getByTestId('toast-success').filter({ hasText: text });

export const dialog = (page: Page): Locator => page.getByRole('dialog');

export const rows = (page: Page): Locator => page.getByTestId('bet-row');
export const rowByTitle = (page: Page, title: string): Locator =>
  rows(page).filter({ has: page.getByTestId('bet-title').getByText(title, { exact: true }) });

const STATUS_BY_LABEL: Record<string, string> = {
  Ganha: 'won',
  Perdida: 'lost',
  Reembolsada: 'void',
  Cashout: 'cashout',
  Pendente: 'pending',
};

/**
 * Ações de uma aposta. Status são trocados pela faixa da linha (escolhe e confirma, menos
 * o cashout, que ainda pede o valor); o resto fica no menu da linha.
 */
export async function betAction(page: Page, title: string, item: string): Promise<void> {
  const row = rowByTitle(page, title).first();
  const status = STATUS_BY_LABEL[item];
  if (status) {
    await row.getByTestId('row-status').click();
    await page.getByTestId(`status-${status}`).check();
    if (status !== 'cashout') await page.getByTestId('status-save').click();
    return;
  }
  await row.getByTestId('bet-menu').click();
  await menuItem(page, item).click();
}

/** Entra no modo de seleção em massa pelo menu Ferramentas. */
export async function startSelection(page: Page): Promise<void> {
  await page.getByTestId('menu-tools').click();
  await menuItem(page, 'Selecionar apostas').click();
}
