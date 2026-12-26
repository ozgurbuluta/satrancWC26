import { useCallback, useSyncExternalStore } from 'react';
import { EVENT_TOUR_ID, TOUR_ID } from './config';
import type { Published } from './lib/standings';

export const officialEvent: Record<string, number> = {
  'rapid-open': 1562607, 'rapid-women': 1562611, 'blitz-open': 1562609, 'blitz-women': 1562612,
};

// A board, a list and an open profile share one refresh per competition.
// No player data or search text leaves the browser.
function feed(id: string) {
  const listeners = new Set<() => void>();
  let table: Published | undefined;
  let timer: number | undefined;
  let busy = false;
  let last = -Infinity;
  const read = async () => {
    if (document.visibilityState === 'hidden' || busy || Date.now() - last < 90_000) return;
    busy = true;
    try {
      const response = await fetch(import.meta.env.BASE_URL + 'api/standings?section=' + id, { credentials: 'omit', signal: AbortSignal.timeout(12_000) });
      if (!response.ok) return;
      const data = await response.json() as { table?: Published | null };
      last = Date.now();
      if (!data.table?.rows?.length || data.table.round < (table?.round ?? 0)) return;
      table = data.table;
      listeners.forEach(notify => notify());
    } catch {
      // Keep the last official round. Scores can still be calculated from the boards.
    } finally {
      busy = false;
    }
  };
  const subscribe = (notify: () => void) => {
    listeners.add(notify);
    if (listeners.size === 1) {
      void read();
      timer = window.setInterval(read, 120_000);
      document.addEventListener('visibilitychange', read);
    }
    return () => {
      listeners.delete(notify);
      if (listeners.size) return;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', read);
    };
  };
  return { subscribe, get: () => table };
}
const feeds = new Map(Object.keys(officialEvent).map(id => [id, feed(id)]));
export function usePublished(id?: string) {
  const source = TOUR_ID === EVENT_TOUR_ID && id ? feeds.get(id) : undefined;
  const subscribe = useCallback((notify: () => void) => source?.subscribe(notify) ?? (() => {}), [source]);
  return useSyncExternalStore(subscribe, () => source?.get());
}
