import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance, InjectOptions } from 'fastify';
import { buildApp } from '../src/app.js';

export interface TestApp {
  app: FastifyInstance;
  dir: string;
  close: () => Promise<void>;
  req: (
    method: string,
    url: string,
    body?: unknown,
    extra?: Partial<InjectOptions>,
  ) => Promise<{ status: number; body: any; headers: Record<string, any>; raw: Buffer }>;
  get: (url: string, extra?: Partial<InjectOptions>) => Promise<any>;
  post: (url: string, body?: unknown, extra?: Partial<InjectOptions>) => Promise<any>;
}

export async function makeApp(): Promise<TestApp> {
  const dir = mkdtempSync(join(tmpdir(), 'stakeforge-test-'));
  const app = await buildApp({
    dbPath: join(dir, 'test.db'),
    webDist: null,
    webhookBackoffMs: 5,
    webhookTimeoutMs: 1000,
    corsOrigins: ['http://example.test'],
  });
  await app.ready();
  const req: TestApp['req'] = async (method, url, body, extra = {}) => {
    const res = await app.inject({
      method: method as 'GET',
      url: url.startsWith('/api/') ? url : `/api/v1${url}`,
      payload: body as never,
      ...extra,
    });
    let parsed: unknown = null;
    const type = String(res.headers['content-type'] ?? '');
    if (type.includes('json') && res.body) parsed = JSON.parse(res.body);
    else parsed = res.body;
    return { status: res.statusCode, body: parsed, headers: res.headers, raw: res.rawPayload };
  };
  const ok = async (
    method: string,
    url: string,
    body?: unknown,
    extra?: Partial<InjectOptions>,
  ) => {
    const r = await req(method, url, body, extra);
    if (r.status >= 400)
      throw new Error(`${method} ${url} → ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  };
  return {
    app,
    dir,
    req,
    get: (url, extra) => ok('GET', url, undefined, extra),
    post: (url, body, extra) => ok('POST', url, body ?? {}, extra),
    close: async () => {
      await app.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export const iso = (day: number, hour = 12, month = 5) =>
  new Date(Date.UTC(2026, month, day, hour)).toISOString();
