import { randomBytes } from 'node:crypto';
import { rmSync, writeFileSync } from 'node:fs';
import Database from 'better-sqlite3';
import { count, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { App } from '../app.js';
import { generateKey } from '../auth.js';
import { schema } from '../db/index.js';
import { badRequest, notFound, unprocessable } from '../errors.js';
import { idParam, pageQuery, settingsBody } from '../schemas.js';
import type { Ctx } from '../services.js';
import { WEBHOOK_EVENTS, sign } from '../webhooks.js';

const BACKUP_VERSION = 1;

const keyBody = z.object({
  name: z.string().trim().min(1, 'Informe o nome.').max(80),
  scopes: z
    .array(z.enum(['read', 'write']))
    .min(1)
    .default(['read']),
});
const webhookBody = z.object({
  url: z
    .string()
    .url('URL inválida.')
    .refine((u) => /^https?:\/\//.test(u), 'Use http ou https.'),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1, 'Escolha ao menos um evento.'),
  secret: z.string().min(8).max(200).optional(),
  active: z.boolean().default(true),
});

export function systemRoutes(app: App, ctx: Ctx) {
  // ---------- configurações ----------
  app.get(
    '/settings',
    { schema: { tags: ['Configurações'], summary: 'Configurações locais' } },
    () => ctx.settings(),
  );
  const save = (body: z.infer<typeof settingsBody>) => {
    const out = ctx.saveSettings(body);
    ctx.clearCache();
    return out;
  };
  app.put(
    '/settings',
    { schema: { tags: ['Configurações'], summary: 'Atualiza configurações', body: settingsBody } },
    (req) => save(req.body),
  );
  app.patch(
    '/settings',
    {
      schema: {
        tags: ['Configurações'],
        summary: 'Atualiza configurações (parcial)',
        body: settingsBody,
      },
    },
    (req) => save(req.body),
  );

  // ---------- chaves de API ----------
  const keyDto = ({ hash: _h, ...k }: typeof schema.apiKeys.$inferSelect) => k;
  app.get(
    '/api-keys',
    { schema: { tags: ['Chaves de API'], summary: 'Lista chaves (sem o segredo)' } },
    () => {
      const rows = ctx.db.select().from(schema.apiKeys).orderBy(desc(schema.apiKeys.id)).all();
      return { data: rows.map(keyDto), total: rows.length };
    },
  );
  app.post(
    '/api-keys',
    {
      schema: {
        tags: ['Chaves de API'],
        summary: 'Cria chave. O valor completo só aparece nesta resposta.',
        body: keyBody,
      },
    },
    (req, reply) => {
      const { key, prefix, hash } = generateKey();
      const row = ctx.db
        .insert(schema.apiKeys)
        .values({ name: req.body.name, scopes: [...new Set(req.body.scopes)], prefix, hash })
        .returning()
        .get();
      reply.code(201);
      return { ...keyDto(row), key };
    },
  );
  app.delete(
    '/api-keys/:id',
    { schema: { tags: ['Chaves de API'], summary: 'Revoga chave', params: idParam } },
    (req, reply) => {
      const row = ctx.db
        .select()
        .from(schema.apiKeys)
        .where(eq(schema.apiKeys.id, req.params.id))
        .get();
      if (!row) throw notFound('Chave de API');
      ctx.db
        .update(schema.apiKeys)
        .set({ revokedAt: new Date().toISOString() })
        .where(eq(schema.apiKeys.id, row.id))
        .run();
      reply.code(204).send();
    },
  );

  // ---------- webhooks ----------
  const findHook = (id: number) => {
    const row = ctx.db.select().from(schema.webhooks).where(eq(schema.webhooks.id, id)).get();
    if (!row) throw notFound('Webhook');
    return row;
  };
  app.get('/webhooks', { schema: { tags: ['Webhooks'], summary: 'Lista webhooks' } }, () => {
    const rows = ctx.db.select().from(schema.webhooks).orderBy(schema.webhooks.id).all();
    return { data: rows, total: rows.length, events: WEBHOOK_EVENTS };
  });
  app.post(
    '/webhooks',
    {
      schema: {
        tags: ['Webhooks'],
        summary: 'Cadastra webhook (URL + eventos). O segredo assina cada entrega (HMAC-SHA256).',
        body: webhookBody,
      },
    },
    (req, reply) => {
      const secret = req.body.secret ?? `whsec_${randomBytes(24).toString('hex')}`;
      reply.code(201);
      return ctx.db
        .insert(schema.webhooks)
        .values({ ...req.body, secret })
        .returning()
        .get();
    },
  );
  app.patch(
    '/webhooks/:id',
    {
      schema: {
        tags: ['Webhooks'],
        summary: 'Edita webhook',
        params: idParam,
        body: webhookBody.partial(),
      },
    },
    (req) => {
      findHook(req.params.id);
      return ctx.db
        .update(schema.webhooks)
        .set(req.body)
        .where(eq(schema.webhooks.id, req.params.id))
        .returning()
        .get();
    },
  );
  app.delete(
    '/webhooks/:id',
    { schema: { tags: ['Webhooks'], summary: 'Remove webhook', params: idParam } },
    (req, reply) => {
      findHook(req.params.id);
      ctx.db.delete(schema.webhooks).where(eq(schema.webhooks.id, req.params.id)).run();
      reply.code(204).send();
    },
  );
  app.get(
    '/webhooks/:id/deliveries',
    {
      schema: {
        tags: ['Webhooks'],
        summary: 'Log de entregas do webhook',
        params: idParam,
        querystring: pageQuery,
      },
    },
    (req) => {
      findHook(req.params.id);
      const rows = ctx.db
        .select()
        .from(schema.webhookDeliveries)
        .where(eq(schema.webhookDeliveries.webhookId, req.params.id))
        .orderBy(desc(schema.webhookDeliveries.id))
        .all();
      const { page, limit } = req.query;
      return {
        data: rows.slice((page - 1) * limit, page * limit),
        total: rows.length,
        page,
        limit,
      };
    },
  );
  app.post(
    '/webhooks/:id/test',
    { schema: { tags: ['Webhooks'], summary: 'Envia um evento de teste', params: idParam } },
    async (req) => {
      const hook = findHook(req.params.id);
      const body = JSON.stringify({
        event: 'ping',
        createdAt: new Date().toISOString(),
        data: { message: 'StakeForge' },
      });
      let statusCode: number | null = null;
      let error: string | null = null;
      try {
        const res = await fetch(hook.url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-stakeforge-event': 'ping',
            'x-stakeforge-signature': sign(hook.secret, body),
          },
          body,
          signal: AbortSignal.timeout(ctx.config.webhookTimeoutMs),
        });
        statusCode = res.status;
        if (!res.ok) error = `HTTP ${res.status}`;
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
      const success = error === null;
      ctx.db
        .insert(schema.webhookDeliveries)
        .values({
          webhookId: hook.id,
          event: 'ping',
          payload: body,
          attempt: 1,
          statusCode,
          success,
          error,
        })
        .run();
      return { success, statusCode, error };
    },
  );

  // ---------- backup / restauração ----------
  const tag = ['Backup'];
  app.get(
    '/backup',
    { schema: { tags: tag, summary: 'Exporta todos os dados em JSON' } },
    (_req, reply) => {
      const tables: Record<string, unknown[]> = {};
      for (const [name, table] of Object.entries(schema.TABLES))
        tables[name] = ctx.db.select().from(table).all();
      reply.header(
        'content-disposition',
        `attachment; filename="stakeforge-backup-${new Date().toISOString().slice(0, 10)}.json"`,
      );
      return {
        app: 'stakeforge',
        version: BACKUP_VERSION,
        exportedAt: new Date().toISOString(),
        tables,
      };
    },
  );

  app.post(
    '/restore',
    {
      schema: {
        tags: tag,
        summary: 'Restaura um backup JSON (substitui todos os dados)',
        body: z
          .object({
            app: z.literal('stakeforge'),
            version: z.number().int(),
            tables: z.record(z.array(z.record(z.unknown()))),
          })
          .passthrough(),
      },
    },
    (req) => {
      if (req.body.version > BACKUP_VERSION)
        throw unprocessable('Backup de uma versão mais nova do StakeForge.');
      const counts: Record<string, number> = {};
      ctx.store.sqlite.pragma('foreign_keys = OFF');
      try {
        ctx.store.sqlite.transaction(() => {
          ctx.store.wipe();
          for (const [name, table] of Object.entries(schema.TABLES)) {
            const rows = req.body.tables[name] ?? [];
            for (let i = 0; i < rows.length; i += 100)
              ctx.db
                .insert(table)
                .values(rows.slice(i, i + 100) as never)
                .run();
            counts[name] = rows.length;
          }
        })();
      } catch (e) {
        throw unprocessable('Backup inválido: ' + (e instanceof Error ? e.message : String(e)));
      } finally {
        ctx.store.sqlite.pragma('foreign_keys = ON');
      }
      ctx.store.seedDefaults();
      ctx.clearCache();
      return { restored: counts };
    },
  );

  app.get(
    '/backup/db',
    { schema: { tags: tag, summary: 'Baixa uma cópia do arquivo SQLite (.db)' } },
    (_req, reply) => {
      ctx.store.sqlite.pragma('wal_checkpoint(TRUNCATE)');
      reply
        .header('content-type', 'application/octet-stream')
        .header(
          'content-disposition',
          `attachment; filename="stakeforge-${new Date().toISOString().slice(0, 10)}.db"`,
        );
      return reply.send(ctx.store.sqlite.serialize());
    },
  );

  app.post(
    '/restore/db',
    {
      schema: {
        tags: tag,
        summary: 'Restaura a partir de um arquivo .db (corpo binário, application/octet-stream)',
      },
    },
    async (req) => {
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length < 100)
        throw badRequest('Envie o arquivo .db como application/octet-stream.');
      if (ctx.store.path === ':memory:')
        throw unprocessable('Restauração de .db indisponível com banco em memória.');
      // Valida em arquivo temporário (um banco em modo WAL não abre direto da memória).
      const probePath = ctx.store.path + '.restore-check';
      try {
        writeFileSync(probePath, body);
        const probe = new Database(probePath, { readonly: true });
        let ok: unknown;
        try {
          ok = probe
            .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='bankrolls'")
            .get();
        } finally {
          probe.close();
        }
        if (!ok) throw new Error('sem tabela bankrolls');
      } catch (e) {
        throw unprocessable(
          'Arquivo .db inválido: ' + (e instanceof Error ? e.message : String(e)),
        );
      } finally {
        for (const suffix of ['', '-wal', '-shm']) rmSync(probePath + suffix, { force: true });
      }
      await ctx.hooks.flush();
      ctx.store.close();
      for (const suffix of ['-wal', '-shm']) rmSync(ctx.store.path + suffix, { force: true });
      writeFileSync(ctx.store.path, body);
      ctx.store.open();
      ctx.clearCache();
      return { restored: true };
    },
  );

  app.post(
    '/data/wipe',
    {
      schema: {
        tags: tag,
        summary: 'Apaga todos os dados (exige confirmação)',
        body: z.object({ confirm: z.literal('APAGAR TUDO') }),
      },
    },
    () => {
      ctx.store.wipe();
      ctx.store.seedDefaults();
      ctx.clearCache();
      return { wiped: true };
    },
  );

  app.get('/meta', { schema: { tags: ['Configurações'], summary: 'Versão e contagens' } }, () => ({
    name: 'StakeForge',
    version: '1.0.0',
    bankrolls: ctx.db.select({ n: count() }).from(schema.bankrolls).get()?.n ?? 0,
    bets: ctx.db.select({ n: count() }).from(schema.bets).get()?.n ?? 0,
  }));
}
