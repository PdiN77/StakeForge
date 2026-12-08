import { defineConfig, devices } from '@playwright/test';

// Uma instância externa usa seu próprio banco; nunca acione o launcher (que recria data/e2e.db).
const isolatedPort = process.env.E2E_ISOLATED_PORT;
const PORT = isolatedPort ?? '4399';
const BASE_URL = `http://127.0.0.1:${PORT}`;

/**
 * Suíte E2E do StakeForge.
 * Um único servidor (API + UI compilada) sobre um SQLite próprio (data/e2e.db), por isso 1 worker.
 * E2E_SKIP_BUILD=1 pula o `npm run build` do launcher (útil ao iterar só nos testes).
 */
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    locale: 'pt-BR',
    // Inputs nativos de data seguem a língua da interface do navegador, não o `lang` da página.
    launchOptions: { args: ['--lang=pt-BR'] },
    timezoneId: 'America/Sao_Paulo',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: 15_000,
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      // Só os specs marcados com @mobile (checagens responsivas).
      name: 'mobile',
      grep: /@mobile/,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: false,
      },
    },
  ],
  webServer: {
    command: 'node e2e/server.mjs',
    url: `${BASE_URL}/api/v1/meta`,
    reuseExistingServer: Boolean(process.env.E2E_REUSE),
    timeout: 300_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
  ...(isolatedPort && { webServer: undefined }),
});
