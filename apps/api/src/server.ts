import { buildApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig();
const app = await buildApp();
try {
  await app.listen({ host: config.host, port: config.port });
  const shown = config.host === '0.0.0.0' ? 'localhost' : config.host;
  console.log(`StakeForge em http://${shown}:${config.port}  ·  API: /api/v1  ·  Docs: /api/docs`);
  if (!config.webDist) console.log('UI não compilada: rode "npm run build" ou use "npm run dev".');
} catch (err) {
  console.error(err);
  process.exit(1);
}
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => void app.close().then(() => process.exit(0)));
}
