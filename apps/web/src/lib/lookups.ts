import type { Lookup, LookupKind } from '@stakeforge/client';
import { useQueries } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api } from './api';

export const LOOKUP_KINDS: LookupKind[] = [
  'sports',
  'competitions',
  'bookmakers',
  'tipsters',
  'categories',
  'bet-types',
  'methods',
];

export interface Lookups {
  ready: boolean;
  list: Record<LookupKind, Lookup[]>;
  name: (kind: LookupKind, id: number | null | undefined) => string;
  get: (kind: LookupKind, id: number | null | undefined) => Lookup | undefined;
}

/** Carrega todos os cadastros (esportes, casas, tipsters…) com cache compartilhado. */
export function useLookups(): Lookups {
  const results = useQueries({
    queries: LOOKUP_KINDS.map((kind) => ({
      queryKey: ['lookup', kind],
      queryFn: () => api.lookups.list(kind),
      staleTime: 60_000,
    })),
  });
  const ready = results.every((r) => r.isSuccess);
  // Depende dos dados em si (referência estável pelo structural sharing do React Query), não do
  // horário da última busca: duas buscas no mesmo milissegundo deixariam a lista desatualizada.
  const data = results.map((r) => r.data);
  return useMemo(() => {
    const list = {} as Record<LookupKind, Lookup[]>;
    const maps = {} as Record<LookupKind, Map<number, Lookup>>;
    LOOKUP_KINDS.forEach((kind, i) => {
      list[kind] = results[i]?.data?.data ?? [];
      maps[kind] = new Map(list[kind].map((l) => [l.id, l]));
    });
    return {
      ready,
      list,
      get: (kind, id) => (id == null ? undefined : maps[kind].get(id)),
      name: (kind, id) => (id == null ? '' : (maps[kind].get(id)?.name ?? '')),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...data, ready]);
}
