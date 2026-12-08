// Launcher do servidor E2E: compila, recria data/e2e.db com os dados de demonstração e sobe
// API + UI em 127.0.0.1:4399. Só Node (sem sintaxe de shell), então roda igual em Windows/macOS/Linux.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DB = 'data/e2e.db';
const env = {
  ...process.env,
  DB_PATH: DB,
  PORT: process.env.E2E_PORT ?? '4399',
  HOST: '127.0.0.1',
  WEBHOOK_BACKOFF_MS: '50',
  WEBHOOK_TIMEOUT_MS: '3000',
};

function run(command, args, options = {}) {
  const res = spawnSync(command, args, { cwd: root, env, stdio: 'inherit', ...options });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    console.error(`[e2e] "${command} ${args.join(' ')}" terminou com código ${res.status}`);
    process.exit(res.status ?? 1);
  }
}

if (!process.env.E2E_SKIP_BUILD) {
  // npm é um .cmd no Windows: precisa de shell para ser encontrado.
  run('npm', ['run', 'build'], { shell: true });
}

mkdirSync(resolve(root, 'data'), { recursive: true });
for (const suffix of ['', '-wal', '-shm', '.restore-check'])
  rmSync(resolve(root, DB + suffix), { force: true });
run(process.execPath, ['apps/api/dist/seed-cli.js', 'demo']);

const server = spawn(process.execPath, ['apps/api/dist/server.js'], {
  cwd: root,
  env,
  stdio: 'inherit',
});
server.on('exit', (code) => process.exit(code ?? 0));
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => {
    server.kill();
  });
}
process.on('exit', () => server.kill());
