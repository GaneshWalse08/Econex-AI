import { Eye, EyeOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { watchlistService } from '../../services/watchlist.service.js';

/** Add / remove this stock from the user's watchlist. Only a list: nothing is bought. */
export default function WatchlistButton({ symbol }) {
  const [state, setState] = useState({ loading: true, on: false, error: null });
  useEffect(() => {
    let live = true;
    watchlistService.list()
      .then((r) => live && setState({ loading: false, on: r.data.items.some((i) => i.symbol === symbol), error: null }))
      .catch((e) => live && setState({ loading: false, on: false, error: e.message }));
    return () => { live = false; };
  }, [symbol]);

  const toggle = async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const r = state.on ? await watchlistService.remove(symbol) : await watchlistService.add(symbol);
      setState({ loading: false, on: r.data.items.some((i) => i.symbol === symbol), error: null });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e.message }));
    }
  };

  const Icon = state.on ? EyeOff : Eye;
  return (
    <div className="flex flex-col items-start gap-1">
      <button type="button" onClick={toggle} disabled={state.loading} aria-pressed={state.on}
        className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-brand-500/50 hover:text-white disabled:opacity-50">
        <Icon className="size-3.5" aria-hidden />
        {state.on ? 'Remove from watchlist' : 'Add to watchlist'}
      </button>
      {state.error && <span role="alert" className="text-[11px] text-loss">{state.error}</span>}
    </div>
  );
}
