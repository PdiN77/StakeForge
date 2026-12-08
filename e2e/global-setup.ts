import { request, type FullConfig } from '@playwright/test';
import { BASE_SETTINGS } from './fixtures';

/** Deixa as preferências num estado conhecido (o fuso padrão do servidor é o da máquina). */
export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]!.use.baseURL!;
  const ctx = await request.newContext({ baseURL });
  const res = await ctx.patch('/api/v1/settings', { data: BASE_SETTINGS });
  if (!res.ok())
    throw new Error(
      `Não foi possível preparar as configurações: ${res.status()} ${await res.text()}`,
    );
  await ctx.dispose();
}
