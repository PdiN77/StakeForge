import { StakeForgeClient, StakeForgeError } from '@stakeforge/client';
import { QueryClient } from '@tanstack/react-query';

export const api = new StakeForgeClient();

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      retry: (n, e) => n < 1 && !(e instanceof StakeForgeError),
    },
  },
});

/** Invalida tudo o que depende de apostas/bankrolls. */
export function invalidateData(): Promise<void> {
  return queryClient.invalidateQueries();
}

const BANKROLL_KEYS = new Set(['bankroll', 'stats', 'bets', 'curve', 'calendar', 'transactions']);

/**
 * Esquece o que estava em cache sobre um bankroll excluído. Sem isso, a invalidação geral
 * tentaria recarregar as consultas dele e o servidor responderia 404.
 */
export function forgetBankroll(id: number): void {
  const predicate = (q: { queryKey: readonly unknown[] }) =>
    BANKROLL_KEYS.has(String(q.queryKey[0])) && q.queryKey[1] === id;
  void queryClient.cancelQueries({ predicate });
  queryClient.removeQueries({ predicate });
  try {
    if (localStorage.getItem('sf-pinned') === String(id)) localStorage.removeItem('sf-pinned');
  } catch {
    /* armazenamento indisponível */
  }
}

export function errorMessage(e: unknown): string {
  if (e instanceof StakeForgeError) return e.message;
  if (e instanceof Error) return e.message;
  return String(e);
}

/** Baixa um arquivo da API (mesma origem). */
export function download(url: string, filename?: string): void {
  const a = document.createElement('a');
  a.href = url;
  if (filename) a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  download(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
