import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, {
  type FastifyBaseLogger,
  type FastifyInstance,
  type RawReplyDefaultExpression,
  type RawRequestDefaultExpression,
  type RawServerDefault,
} from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  jsonSchemaTransform,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { authorize } from './auth.js';
import { loadConfig, type Config } from './config.js';
import { Store } from './db/index.js';
import { ApiError } from './errors.js';
import { analyzerRoutes } from './routes/analyzer.js';
import { balanceSheetRoutes } from './routes/balancesheets.js';
import { bankrollRoutes } from './routes/bankrolls.js';
import { betRoutes } from './routes/bets.js';
import { ioRoutes } from './routes/io.js';
import { lookupRoutes } from './routes/lookups.js';
import { systemRoutes } from './routes/system.js';
import { toolRoutes } from './routes/tools.js';
import { Ctx } from './services.js';

export type App = FastifyInstance<
  RawServerDefault,
  RawRequestDefaultExpression,
  RawReplyDefaultExpression,
  FastifyBaseLogger,
  ZodTypeProvider
>;

declare module 'fastify' {
  interface FastifyInstance {
    ctx: Ctx;
  }
}

export async function buildApp(overrides: Partial<Config> = {}): Promise<FastifyInstance> {
  const config = loadConfig(overrides);
  const store = new Store(config.dbPath);
  const ctx = new Ctx(store, config);

  const app = Fastify({
    logger: config.logger,
    bodyLimit: 20 * 1024 * 1024,
    ajv: { customOptions: { coerceTypes: false } },
  });
  app.decorate('ctx', ctx);
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(() => (data) => JSON.stringify(data));

  app.addContentTypeParser(
    'application/octet-stream',
    { parseAs: 'buffer', bodyLimit: 512 * 1024 * 1024 },
    (_req, body, done) => done(null, body),
  );

  app.setErrorHandler((err: unknown, _req, reply) => {
    if (err instanceof ApiError) return reply.code(err.statusCode).send(err.toJSON());
    if (hasZodFastifySchemaValidationErrors(err)) {
      const details = err.validation.map((v) => ({
        path: v.instancePath.replace(/^\//, '').replace(/\//g, '.'),
        message: v.message,
      }));
      const first = details[0];
      return reply.code(400).send({
        error: {
          code: 'validation_error',
          message: first
            ? `${first.path ? first.path + ': ' : ''}${first.message}`
            : 'Requisição inválida.',
          details,
        },
      });
    }
    const e = err as { statusCode?: number; message?: string; code?: string };
    if (e.statusCode && e.statusCode >= 400 && e.statusCode < 500) {
      const code =
        e.statusCode === 404
          ? 'not_found'
          : e.statusCode === 401
            ? 'unauthorized'
            : e.statusCode === 403
              ? 'forbidden'
              : 'bad_request';
      return reply
        .code(e.statusCode)
        .send({ error: { code, message: e.message ?? 'Requisição inválida.', details: null } });
    }
    app.log.error(err);
    return reply
      .code(500)
      .send({ error: { code: 'internal_error', message: 'Erro interno.', details: null } });
  });

  if (config.corsOrigins)
    await app.register(cors, {
      origin: config.corsOrigins,
      allowedHeaders: ['content-type', 'x-api-key', 'idempotency-key'],
      exposedHeaders: ['content-disposition', 'idempotent-replay'],
    });

  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'StakeForge API',
        version: '1.0.0',
        description:
          'API REST local do StakeForge. A UI local acessa sem chave (só de localhost); clientes externos usam o header X-API-Key com escopos read/write.',
      },
      servers: [{ url: '/' }],
      components: {
        securitySchemes: { apiKey: { type: 'apiKey', name: 'X-API-Key', in: 'header' } },
      },
      security: [{ apiKey: [] }, {}],
    },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUi, { routePrefix: '/api/docs' });
  app.get('/api/openapi.json', { schema: { hide: true } }, () => app.swagger());

  await app.register(
    async (instance) => {
      const api = instance.withTypeProvider<ZodTypeProvider>();
      api.addHook('onRequest', async (req) => authorize(ctx.store, req, config.trustNetwork));
      bankrollRoutes(api, ctx);
      betRoutes(api, ctx);
      lookupRoutes(api, ctx);
      balanceSheetRoutes(api, ctx);
      analyzerRoutes(api, ctx);
      toolRoutes(api, ctx);
      systemRoutes(api, ctx);
      ioRoutes(api, ctx);
    },
    { prefix: '/api/v1' },
  );

  if (config.webDist) {
    await app.register(fastifyStatic, { root: config.webDist });
    app.setNotFoundHandler((req, reply) => {
      const path = req.url.split('?', 1)[0]!;
      const wantsHtml = req.headers.accept?.includes('text/html');
      if (
        req.method === 'GET' &&
        wantsHtml &&
        !path.startsWith('/api/') &&
        !path.startsWith('/assets/')
      ) {
        return reply.header('Cache-Control', 'no-cache').sendFile('index.html');
      }
      return reply
        .code(404)
        .send({ error: { code: 'not_found', message: 'Rota não encontrada.', details: null } });
    });
  } else {
    app.setNotFoundHandler((_req, reply) =>
      reply
        .code(404)
        .send({ error: { code: 'not_found', message: 'Rota não encontrada.', details: null } }),
    );
  }

  app.addHook('onClose', async () => {
    await ctx.hooks.flush();
    ctx.store.close();
  });
  return app;
}
