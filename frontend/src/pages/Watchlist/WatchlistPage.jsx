import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import Change from '../../components/market/Change.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { watchlistService } from '../../services/watchlist.service.js';
import { formatDateIST, formatPrice, formatRupeeCompact } from '../../utils/format.js';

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
        <CardHeader title="Stocks you follow" subtitle={data ? `${items.length} of ${data.data.max} places used` : undefined} />
        {res.loading && <LoadingState label="Loading your watchlist…" />}
        {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
        {error && <p role="alert" className="mb-3 text-sm text-loss">{error}</p>}
        {data && items.length === 0 && (
          <EmptyState title="Your watchlist is empty"
            description="Open any company from the Stock Explorer and press “Add to watchlist”. It will appear here with its latest price." />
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
