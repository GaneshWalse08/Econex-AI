import { useEffect, useState } from 'react';
import { watchlistService } from '../services/watchlist.service.js';

const symbolsOf = (r) => new Set(r.data.items.map((i) => i.symbol));

/** The user's watchlist for a page that shows many companies: one load, add/remove one, add several. */
export function useWatchlist() {
  const [state, setState] = useState({ on: null, busy: true, error: null }); // on = null: not known yet
  useEffect(() => {
    let live = true;
    watchlistService.list()
      .then((r) => live && setState({ on: symbolsOf(r), busy: false, error: null }))
      .catch((e) => live && setState({ on: null, busy: false, error: e.message }));
    return () => { live = false; };
  }, []);

  async function run(work) {
    setState((s) => ({ ...s, busy: true, error: null }));
    try {
      const r = await work();
      setState({ on: symbolsOf(r), busy: false, error: null });
    } catch (e) {
      setState((s) => ({ ...s, busy: false, error: e.message }));
    }
  }

  return {
    ...state,
    toggle: (symbol) => run(() => (state.on?.has(symbol) ? watchlistService.remove(symbol) : watchlistService.add(symbol))),
    addAll: async (symbols) => {
      for (const s of symbols.filter((x) => !state.on?.has(x))) {
        let failed = false;
        // One at a time: the list is kept after each one, so a full watchlist stops here without losing the others.
        // eslint-disable-next-line no-await-in-loop, no-loop-func
        await run(() => watchlistService.add(s).catch((e) => { failed = true; throw e; }));
        if (failed) break;
      }
    },
  };
}
