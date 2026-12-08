import { createHmac } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Config } from './config.js';
import type { Store } from './db/index.js';
import { schema } from './db/index.js';

export const WEBHOOK_EVENTS = [
  'bet.created',
  'bet.updated',
  'bet.settled',
  'bet.deleted',
  'bankroll.updated',
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export function sign(secret: string, body: string): string {
  return 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Entrega webhooks com assinatura HMAC-SHA256, até 3 tentativas com backoff e log de entregas. */
export class WebhookDispatcher {
  private pending = new Set<Promise<void>>();
  constructor(
    private store: Store,
    private config: Pick<Config, 'webhookBackoffMs' | 'webhookTimeoutMs'>,
  ) {}

  emit(event: WebhookEvent, data: unknown): void {
    let hooks: (typeof schema.webhooks.$inferSelect)[];
    try {
      hooks = this.store.db
        .select()
        .from(schema.webhooks)
        .where(eq(schema.webhooks.active, true))
        .all();
    } catch {
      return;
    }
    for (const hook of hooks) {
      if (!hook.events.includes(event)) continue;
      const body = JSON.stringify({ event, createdAt: new Date().toISOString(), data });
      const p = this.deliver(hook, event, body).finally(() => this.pending.delete(p));
      this.pending.add(p);
    }
  }

  /** Aguarda as entregas em andamento (usado em testes e no encerramento). */
  async flush(): Promise<void> {
    while (this.pending.size > 0) await Promise.allSettled([...this.pending]);
  }

  private async deliver(
    hook: typeof schema.webhooks.$inferSelect,
    event: string,
    body: string,
  ): Promise<void> {
    for (let attempt = 1; attempt <= 3; attempt++) {
      let statusCode: number | null = null;
      let error: string | null = null;
      try {
        const res = await fetch(hook.url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'user-agent': 'StakeForge-Webhook/1.0',
            'x-stakeforge-event': event,
            'x-stakeforge-signature': sign(hook.secret, body),
            'x-stakeforge-attempt': String(attempt),
          },
          body,
          signal: AbortSignal.timeout(this.config.webhookTimeoutMs),
        });
        statusCode = res.status;
        if (!res.ok) error = `HTTP ${res.status}`;
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
      const success = error === null;
      try {
        this.store.db
          .insert(schema.webhookDeliveries)
          .values({ webhookId: hook.id, event, payload: body, attempt, statusCode, success, error })
          .run();
      } catch {
        return; // webhook removido ou banco trocado durante a entrega
      }
      if (success) return;
      if (attempt < 3) await sleep(this.config.webhookBackoffMs * 2 ** (attempt - 1));
    }
  }
}
