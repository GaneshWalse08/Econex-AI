import { useAsync } from './useAsync.js';
import { useMarketUpdates } from './useMarketUpdates.js';

/** useAsync + automatic refetch whenever the backend announces new market data. */
export function useLiveResource(loader, deps = []) {
  const state = useAsync(loader, deps);
  useMarketUpdates(() => state.reload());
  return state;
}
