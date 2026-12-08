import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = dirname(fileURLToPath(import.meta.url));
/** Raiz do monorepo (apps/api/src → ../../..). */
export const ROOT = resolve(here, '../../..');

dotenv.config({ path: resolve(ROOT, '.env') });

export interface Config {
  host: string;
  port: number;
  dbPath: string;
  corsOrigins: string[] | boolean;
  webDist: string | null;
  webhookBackoffMs: number;
  webhookTimeoutMs: number;
  logger: boolean;
  /** Dispensa a chave de API também fora de loopback (uso: contêiner publicado só em localhost). */
  trustNetwork: boolean;
}

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const env = process.env;
  const cors = env.CORS_ORIGINS?.trim();
  const webDist = resolve(ROOT, 'apps/web/dist');
  return {
    host: env.HOST ?? '127.0.0.1',
    port: Number(env.PORT ?? 4317),
    dbPath: env.DB_PATH ? resolve(ROOT, env.DB_PATH) : resolve(ROOT, 'data/stakeforge.db'),
    corsOrigins: !cors ? false : cors === '*' ? true : cors.split(',').map((s) => s.trim()),
    webDist: existsSync(webDist) ? webDist : null,
    webhookBackoffMs: Number(env.WEBHOOK_BACKOFF_MS ?? 1000),
    webhookTimeoutMs: Number(env.WEBHOOK_TIMEOUT_MS ?? 5000),
    logger: env.LOG === 'true',
    trustNetwork: env.TRUST_NETWORK === 'true',
    ...overrides,
  };
}
