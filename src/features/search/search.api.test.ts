import { expect, it, vi } from 'vitest';
import { searchVerses } from './search.api.ts';
import type { SearchRequest, SearchResponse } from './search.types.ts';

it('rejects a query whose index failed to load, and answers the next one', async () => {
  let online = false;
  vi.stubGlobal(
    'Worker',
    class {
      onmessage = (_: { data: SearchResponse }) => {};
      postMessage(request: SearchRequest) {
        if (request.type !== 'query') return;
        const { id } = request;
        this.onmessage({
          data: online ? { type: 'results', id, hits: [] } : { type: 'error', id, message: 'offline' },
        });
      }
    },
  );

  await expect(searchVerses('mercy', 'en')).rejects.toThrow('offline');
  online = true;
  await expect(searchVerses('mercy', 'en')).resolves.toEqual([]);
});
