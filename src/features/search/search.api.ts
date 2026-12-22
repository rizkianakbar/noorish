import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import { createStore } from '#/lib/store.ts';
import type { SearchHit, SearchRequest, SearchResponse } from './search.types.ts';

/**
 * Whether the worker's index can answer queries yet.
 */
export const searchIndexStore = createStore({ ready: false });

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, { resolve: (hits: SearchHit[]) => void; reject: (error: Error) => void }>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./search.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (event: MessageEvent<SearchResponse>) => {
    const message = event.data;
    if (message.type !== 'error') searchIndexStore.set((s) => (s.ready ? s : { ready: true }));
    if (message.type === 'ready' || message.id === null) return;
    const query = pending.get(message.id);
    pending.delete(message.id);
    if (message.type === 'error') query?.reject(new Error(message.message));
    else query?.resolve(message.hits);
  };
  return worker;
}

/**
 * Start loading the index for `lang` in the background. Safe to call repeatedly.
 */
export function warmSearch(lang: 'en' | 'id') {
  if (typeof Worker === 'undefined') return;
  getWorker().postMessage({ type: 'init', lang } satisfies SearchRequest);
}

export function searchVerses(query: string, lang: 'en' | 'id'): Promise<SearchHit[]> {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ type: 'query', id, query, lang } satisfies SearchRequest);
  });
}

export const searchQueries = {
  verses: (query: string, lang: 'en' | 'id') =>
    queryOptions({
      queryKey: ['search', lang, query],
      // Keeps its query, so highlights match the results on screen, not the newer text being searched.
      queryFn: async () => ({ query, hits: await searchVerses(query, lang) }),
      enabled: query.length >= 3,
      // Until the new answer arrives, the previous results stay up.
      placeholderData: keepPreviousData,
      // The index never changes while the app is open.
      staleTime: Number.POSITIVE_INFINITY,
    }),
};
