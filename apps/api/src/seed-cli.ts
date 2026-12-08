import { loadConfig } from './config.js';
import { Store } from './db/index.js';
import { seedDemo } from './seed.js';
import { Ctx } from './services.js';

const mode = process.argv[2];
const config = loadConfig();
const store = new Store(config.dbPath);
const ctx = new Ctx(store, config);

if (mode === 'reset') {
  store.wipe();
  store.seedDefaults();
  console.log(`Banco zerado: ${config.dbPath} (esportes padrão recriados).`);
} else if (mode === 'demo') {
  const t = Date.now();
  const out = seedDemo(ctx);
  console.log(
    `Demo criada em ${Date.now() - t} ms: ${out.bets} apostas em ${out.bankrolls.map((b) => `"${b.name}" (${b.bets})`).join(' e ')}.`,
  );
} else {
  console.error('Uso: seed-cli <demo|reset>');
  process.exitCode = 1;
}
store.close();
