import { ArrowDown, ArrowUp, Search, Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import Explain from '../../components/help/Explain.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import { EmptyState } from '../../components/feedback/States.jsx';
import Change from '../../components/market/Change.jsx';
import MarketStates from '../../components/market/MarketStates.jsx';
import Button from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { useDebounce } from '../../hooks/useDebounce.js';
import { useLiveResource } from '../../hooks/useLiveResource.js';
import { stockService } from '../../services/stock.service.js';
import { watchlistService } from '../../services/watchlist.service.js';
import { formatIndianCompact, formatPrice, formatRupeeCompact } from '../../utils/format.js';

const COLUMNS = [
  { key: 'symbol', label: 'Company' },
  { key: 'last', label: 'Price (₹)', align: 'right', term: 'price' },
  { key: 'changePct', label: 'Change', align: 'right', term: 'change' },
  { key: 'volume', label: 'Volume', align: 'right', term: 'volume' },
  { key: 'tradedValue', label: 'Traded value', align: 'right', term: 'tradedValue' },
  { key: 'marketCap', label: 'Market cap', align: 'right', term: 'marketCap' },
];

export default function StockExplorerPage() {
  const [search, setSearch] = useState('');
  const [sector, setSector] = useState('');
  const [sort, setSort] = useState({ key: 'marketCap', order: 'desc' });
  const [page, setPage] = useState(1);
  const q = useDebounce(search.trim());

  const params = { search: q || undefined, sector: sector || undefined, sort: sort.key, order: sort.order, page, limit: 25 };
  const res = useLiveResource(() => stockService.list(params), [q, sector, sort.key, sort.order, page]);
  const d = res.data?.data;

  // Watchlist: which symbols are on it, and a one-click add/remove per row.
  const [watched, setWatched] = useState(new Set());
  const [busy, setBusy] = useState(null);
  const [wlError, setWlError] = useState(null);
  useEffect(() => {
    watchlistService.list().then((r) => setWatched(new Set(r.data.items.map((i) => i.symbol)))).catch(() => {});
  }, []);
  const toggleWatch = async (symbol) => {
    setBusy(symbol); setWlError(null);
    try {
      const r = watched.has(symbol) ? await watchlistService.remove(symbol) : await watchlistService.add(symbol);
      setWatched(new Set(r.data.items.map((i) => i.symbol)));
    } catch (e) { setWlError(e.message); } finally { setBusy(null); }
  };

  const toggleSort = (key) => {
    setPage(1);
    setSort((s) => (s.key === key ? { key, order: s.order === 'asc' ? 'desc' : 'asc' } : { key, order: key === 'symbol' ? 'asc' : 'desc' }));
  };

  return (
    <div className="space-y-6">
      <PageIntro page="stockExplorer" title="Stock explorer" />

      <div className="flex flex-wrap gap-3" role="search">
        <label className="relative min-w-[240px] flex-1">
          <span className="sr-only">Search by name or symbol</span>
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" aria-hidden />
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search company or symbol…"
            className="w-full rounded-lg border border-white/10 bg-ink-900 py-2.5 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-brand-500 focus:outline-none" />
        </label>
        <label>
          <span className="sr-only">Filter by sector</span>
          <select value={sector} onChange={(e) => { setSector(e.target.value); setPage(1); }}
            className="rounded-lg border border-white/10 bg-ink-900 px-3 py-2.5 text-sm text-slate-100 focus:border-brand-500 focus:outline-none">
            <option value="">All sectors</option>
            {(d?.sectors ?? []).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
      </div>

      <Card>
        <Explain id="stockTable" />
        <p className="mb-3 text-xs text-slate-400">Tip: press the <Star className="inline size-3.5 align-[-2px]" aria-hidden /> star on any row to add that stock to <Link to="/watchlist" className="text-sky-300 hover:text-sky-200">My Watchlist</Link>.</p>
        {wlError && <p role="alert" className="mb-3 text-sm text-loss">{wlError}</p>}
        <MarketStates {...res}>
          {d && d.items.length === 0 && <EmptyState title="No stocks match your filters" />}
          {d && d.items.length > 0 && (
            <>
              <div className="-mx-5 overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                      {COLUMNS.map((c) => (
                        <th key={c.key} className={`px-3 py-2 font-medium first:pl-5 last:pr-5 ${c.align === 'right' ? 'text-right' : ''}`}
                          aria-sort={sort.key === c.key ? (sort.order === 'asc' ? 'ascending' : 'descending') : 'none'}>
                          <button type="button" onClick={() => toggleSort(c.key)} aria-describedby={c.term ? `col-def-${c.key}` : undefined} className="inline-flex items-center gap-1 uppercase hover:text-slate-200">
                            {c.term ? <Term k={c.term} align="right" focusable={false} id={`col-def-${c.key}`}>{c.label}</Term> : c.label}
                            {sort.key === c.key && (sort.order === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                          </button>
                        </th>
                      ))}
                      <th className="py-2 pr-5 text-right font-medium">Watch</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {d.items.map((s) => (
                      <tr key={s.symbol} className="hover:bg-white/[0.02]">
                        <td className="py-2.5 pl-5 pr-3">
                          <Link to={`/stocks/${encodeURIComponent(s.symbol)}`} className="group block">
                            <span className="font-medium text-slate-100 group-hover:text-brand-300">{s.symbol}</span>
                            <span className="block max-w-[260px] truncate text-xs text-slate-500">{s.name} · {s.sector}</span>
                          </Link>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-100">{formatPrice(s.last)}</td>
                        <td className="px-3 py-2.5 text-right"><Change pct={s.changePct} /></td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-300">{formatIndianCompact(s.volume)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-300">{formatRupeeCompact(s.tradedValue)}</td>
                        <td className="py-2.5 pl-3 pr-3 text-right tabular-nums text-slate-300">{formatRupeeCompact(s.marketCap)}</td>
                        <td className="py-2.5 pr-5 text-right">
                          <button type="button" onClick={() => toggleWatch(s.symbol)} disabled={busy === s.symbol} aria-pressed={watched.has(s.symbol)}
                            aria-label={`${watched.has(s.symbol) ? 'Remove' : 'Add'} ${s.symbol} ${watched.has(s.symbol) ? 'from' : 'to'} watchlist`}
                            title={watched.has(s.symbol) ? 'On your watchlist: click to remove' : 'Add to watchlist'}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-white/5 hover:text-amber-300 disabled:opacity-50">
                            <Star className={`size-4 ${watched.has(s.symbol) ? 'fill-amber-300 text-amber-300' : ''}`} aria-hidden />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 flex items-center justify-between text-sm text-slate-400">
                <span>{d.total} stocks · page {d.page} of {d.pages}</span>
                <div className="flex gap-2">
                  <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                  <Button variant="secondary" disabled={page >= d.pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
                </div>
              </div>
              <DataFooter meta={res.data.meta} />
            </>
          )}
        </MarketStates>
      </Card>
    </div>
  );
}
