import { createHash, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import type { Store } from './db/index.js';
import { schema } from './db/index.js';
import { ApiError } from './errors.js';

export type Scope = 'read' | 'write';

export function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

/** Gera uma chave nova. O valor completo só é mostrado uma vez; guarda-se apenas o hash. */
export function generateKey(): { key: string; prefix: string; hash: string } {
  const key = `sf_${randomBytes(24).toString('base64url')}`;
  return { key, prefix: key.slice(0, 10), hash: hashKey(key) };
}

export function isLoopback(ip: string | undefined): boolean {
  if (!ip) return false;
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1' || ip.startsWith('127.');
}

/**
 * Regras: com X-API-Key, a chave precisa ser válida e ter o escopo do método
 * (read para GET/HEAD, write para o resto). Sem chave, só localhost passa (UI local),
 * a menos que TRUST_NETWORK=true (contêiner cuja porta só é publicada em localhost).
 */
export function authorize(store: Store, req: FastifyRequest, trustNetwork = false): void {
  const header = req.headers['x-api-key'];
  const key = Array.isArray(header) ? header[0] : header;
  const needed: Scope = req.method === 'GET' || req.method === 'HEAD' ? 'read' : 'write';
  if (!key) {
    if (trustNetwork || isLoopback(req.ip)) return;
    throw new ApiError('unauthorized', 'Informe uma chave de API no header X-API-Key.');
  }
  const row = store.db
    .select()
    .from(schema.apiKeys)
    .where(eq(schema.apiKeys.hash, hashKey(key)))
    .get();
  if (!row || row.revokedAt)
    throw new ApiError('unauthorized', 'Chave de API inválida ou revogada.');
  if (!row.scopes.includes(needed)) {
    throw new ApiError('forbidden', `A chave não tem o escopo "${needed}".`);
  }
  store.db
    .update(schema.apiKeys)
    .set({ lastUsedAt: new Date().toISOString() })
    .where(eq(schema.apiKeys.id, row.id))
    .run();
}
