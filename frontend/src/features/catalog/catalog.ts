import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { productApi } from '@/api/endpoints';
import type { CatalogResponse, ProductResponse } from '@/types/api';
import { normalizeBarcode } from '@/lib/barcode';

export interface Catalog {
  serverTime: string;
  byId: Map<string, ProductResponse>;
  byBarcode: Map<string, ProductResponse>;
  /** Sorted by name, with a pre-lowercased search string. */
  entries: { product: ProductResponse; haystack: string }[];
}

const OVERLAP_MS = 60_000;
export const catalogKey = (shopId: string, userId: string) => ['catalog', shopId, userId] as const;

export function mergeCatalog(previous: Catalog | undefined, res: CatalogResponse): Catalog {
  if (previous && res.products.length === 0) return { ...previous, serverTime: res.serverTime };
  const byId = new Map(previous?.byId);
  for (const p of res.products) {
    if (p.isActive) byId.set(p.id, p);
    else byId.delete(p.id);
  }
  const entries = [...byId.values()]
    .sort((a, b) => a.name.localeCompare(b.name, 'en-IN'))
    .map((product) => ({ product, haystack: `${product.name} ${product.sku ?? ''} ${product.barcode ?? ''}`.toLowerCase() }));
  const byBarcode = new Map(entries.flatMap(({ product }) => (product.barcode ? [[product.barcode, product] as const] : [])));
  return { serverTime: res.serverTime, byId, byBarcode, entries };
}

export function useCatalog(shopId: string, userId: string) {
  const client = useQueryClient();
  const queryKey = catalogKey(shopId, userId);
  return useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      const previous = client.getQueryData<Catalog>(queryKey);
      const since = previous ? new Date(Date.parse(previous.serverTime) - OVERLAP_MS).toISOString() : undefined;
      return mergeCatalog(previous, await productApi.catalog(since, signal));
    },
    staleTime: 60_000,            // focus refetches at most once a minute
    gcTime: Infinity,
    refetchOnWindowFocus: true,
    refetchInterval: false,       // never poll: it keeps Neon awake
    structuralSharing: false,     // the value holds Maps
  });
}

/** After own writes, sales and any 409. Runs a delta fetch. */
export const refreshCatalog = (client: QueryClient) => client.invalidateQueries({ queryKey: ['catalog'] });
/** After NOT_FOUND from preview/checkout (a demo reset hard-deletes rows, which a delta cannot report). */
export const reloadCatalog = (client: QueryClient) => client.resetQueries({ queryKey: ['catalog'] });

export function findByCode(catalog: Catalog, raw: string): ProductResponse | undefined {
  const code = normalizeBarcode(raw);
  return code ? catalog.byBarcode.get(code) : undefined;
}

export function searchCatalog(catalog: Catalog, query: string, limit = 20): ProductResponse[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const exact = findByCode(catalog, query);
  const words = q.split(/\s+/);
  const ranked: { p: ProductResponse; rank: number }[] = [];
  for (const { product, haystack } of catalog.entries) {
    if (product.id === exact?.id || !words.every((w) => haystack.includes(w))) continue;
    const rank = product.sku?.toLowerCase() === q ? 0 : product.name.toLowerCase().startsWith(q) ? 1 : 2;
    ranked.push({ p: product, rank });
  }
  ranked.sort((a, b) => a.rank - b.rank);
  return [...(exact ? [exact] : []), ...ranked.map((r) => r.p)].slice(0, limit);
}
