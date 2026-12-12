import { Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import Change from '../../components/market/Change.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { stockService } from '../../services/stock.service.js';
import { watchlistService } from '../../services/watchlist.service.js';
import { formatDateIST, formatPrice, formatRupeeCompact } from '../../utils/format.js';

/** Search box: type a name or symbol, press Add. */
function AddStock({ onAdded, have }) {
  const [text, setText] = useState('');
  const q = useDebounce(text.trim());
  const [results, setResults] = useState([]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  useEffect(() => {
    if (!q) { setResults([]); return undefined; }
    let live = true;
    stockService.list({ search: q, limit: 6, sort: 'marketCap', order: 'desc' })
      .then((r) => live && setResults(r.data.items)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [q]);
  const add = async (symbol) => {
    setBusy(symbol); setError(null);
    try { onAdded(await watchlistService.add(symbol)); setText(''); } catch (e) { setError(e.message); } finally { setBusy(null); }
  };
  return (
    <div>
      <label className="relative block max-w-md">
        <span className="sr-only">Search a company to add</span>
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" aria-hidden />
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a company name or symbol, e.g. Infosys or TCS"
          className="w-full rounded-lg border border-white/10 bg-ink-900 py-2.5 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-brand-500 focus:outline-none" />
      </label>
      {q && (
        <ul className="mt-2 max-w-md divide-y divide-white/5 rounded-lg border border-white/10 bg-ink-900" aria-label="Search results">
          {results.length === 0 && <li className="px-3 py-2 text-xs text-slate-500">No matching stock</li>}
          {results.map((r) => (
            <li key={r.symbol} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span><span className="font-medium text-slate-100">{r.symbol}</span> <span className="text-xs text-slate-500">{r.name}</span></span>
              {have.has(r.symbol) ? <span className="text-xs text-slate-500">Already added</span> : (
                <button type="button" onClick={() => add(r.symbol)} disabled={busy === r.symbol} aria-label={`Add ${r.symbol}`}
                  className="inline-flex items-center gap-1 rounded-md bg-brand-500/15 px-2.5 py-1 text-xs font-medium text-brand-300 hover:bg-brand-500/25 disabled:opacity-50">
                  <Plus className="size-3.5" aria-hidden /> Add
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-loss">{error}</p>}
      <p className="mt-2 text-xs text-slate-500">
        You can also press the star in the <Link to="/stocks" className="text-sky-300 hover:text-sky-200">Stock Explorer</Link>, or “Add to watchlist” on any company page.
      </p>
    </div>
  );
}

export default function WatchlistPage() {
  const res = useAsync(() => watchlistService.list(), []);
  const [override, setOverride] = useState(null);
  const [error, setError] = useState(null);
  const data = override ?? res.data;
  const remove = async (symbol) => {
    setError(null);
    try { setOverride(await watchlistService.remove(symbol)); } catch (e) { setError(e.message); }
  };
  const items = data?.data.items ?? [];

  return (
    <div className="space-y-6">
      <PageIntro page="watchlist" title="My watchlist" />
      <Card>
        <CardHeader title="Add a stock" />
        <AddStock onAdded={setOverride} have={new Set(items.map((i) => i.symbol))} />
      </Card>
      <Card>
        <CardHeader title="Stocks you follow" subtitle={data ? `${items.length} of ${data.data.max} places used` : undefined} />
        {res.loading && <LoadingState label="Loading your watchlist…" />}
        {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
        {error && <p role="alert" className="mb-3 text-sm text-loss">{error}</p>}
        {data && items.length === 0 && (
          <EmptyState title="Your watchlist is empty"
            description="Use the “Add a stock” box above, the star in the Stock Explorer, or “Add to watchlist” on a company page." />
        )}
        {items.length > 0 && (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <caption className="sr-only">My watchlist</caption>
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="px-5 py-2 font-medium">Company</th>
                  <th className="px-2 py-2 text-right font-medium"><Term k="price" align="right">Price (₹)</Term></th>
                  <th className="px-2 py-2 text-right font-medium"><Term k="change" align="right">Change</Term></th>
                  <th className="px-2 py-2 text-right font-medium"><Term k="week52" align="right">52-week range</Term></th>
                  <th className="px-2 py-2 text-right font-medium"><Term k="marketCap" align="right">Mkt cap</Term></th>
                  <th className="px-2 py-2 text-right font-medium">Added</th>
                  <th className="px-5 py-2"><span className="sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {items.map(({ symbol, addedAt, quote: q }) => (
                  <tr key={symbol} className="hover:bg-white/[0.02]">
                    <td className="px-5 py-2.5">
                      <Link to={`/stocks/${encodeURIComponent(symbol)}`} className="group block">
                        <span className="font-medium text-slate-100 group-hover:text-brand-300">{symbol}</span>
                        <span className="block max-w-[240px] truncate text-xs text-slate-500">{q?.name ?? 'No quote stored'}{q?.sector ? ` · ${q.sector}` : ''}</span>
                      </Link>
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-slate-100">{formatPrice(q?.last)}</td>
                    <td className="px-2 py-2.5 text-right"><Change pct={q?.changePct} /></td>
                    <td className="px-2 py-2.5 text-right text-xs tabular-nums text-slate-400">{q?.fiftyTwoWeekLow != null ? `${formatPrice(q.fiftyTwoWeekLow)} – ${formatPrice(q.fiftyTwoWeekHigh)}` : '—'}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-slate-400">{formatRupeeCompact(q?.marketCap)}</td>
                    <td className="px-2 py-2.5 text-right text-xs text-slate-500">{formatDateIST(addedAt)}</td>
                    <td className="px-5 py-2.5 text-right">
                      <button type="button" onClick={() => remove(symbol)} aria-label={`Remove ${symbol} from watchlist`}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-white/5 hover:text-loss">
                        <Trash2 className="size-3.5" aria-hidden /> Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <DataFooter meta={data.meta} />}
      </Card>
    </div>
  );
}
