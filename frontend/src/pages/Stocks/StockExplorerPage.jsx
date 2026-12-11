import { ArrowDown, ArrowUp, Search } from 'lucide-react';
import { useState } from 'react';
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

  const toggleSort = (key) => {
    setPage(1);
    setSort((s) => (s.key === key ? { key, order: s.order === 'asc' ? 'desc' : 'asc' } : { key, order: key === 'symbol' ? 'asc' : 'desc' }));
  };

  return (
    <div className="space-y-6">
      <PageIntro page="stockExplorer" title="Stock explorer">
        <p className="mt-1 text-xs text-slate-500">ESG filters arrive with the ESG module (Phase 3).</p>
      </PageIntro>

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
                        <td className="py-2.5 pl-3 pr-5 text-right tabular-nums text-slate-300">{formatRupeeCompact(s.marketCap)}</td>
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
