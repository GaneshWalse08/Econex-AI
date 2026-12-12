import { Link } from 'react-router';
import DataFooter from '../feedback/DataFooter.jsx';
import { ErrorState, LoadingState } from '../feedback/States.jsx';
import { Card, CardHeader } from '../ui/Card.jsx';
import { useLiveResource } from '../../hooks/useLiveResource.js';
import { stockService } from '../../services/stock.service.js';
import { cn } from '../../utils/cn.js';
import InfoTip from './InfoTip.jsx';
import { monthYear } from './format.js';

const nf = (d) => new Intl.NumberFormat('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
const num = (v, d = 0) => (v == null ? '—' : nf(d).format(v).replace('-', '−'));
const pct = (v, d = 0) => (v == null ? '—' : `${(v * 100).toFixed(d).replace('-', '−')}%`);

const COLS = [
  { key: 'price', label: 'CMP ₹', fmt: (v) => num(v, 2), tip: 'Current market price of one share.' },
  { key: 'pe', label: 'P/E', fmt: (v) => num(v, 1), tip: 'Market cap ÷ net profit of the last 4 quarters (or the last full year when quarters are missing).' },
  { key: 'marketCapCr', label: 'Mar cap ₹ Cr', fmt: (v) => num(v), tip: 'Market value of the whole company.' },
  { key: 'dividendYield', label: 'Div yld', fmt: (v) => pct(v, 2), tip: 'Yearly dividend ÷ share price.' },
  { key: 'netProfitQtrCr', label: 'NP qtr ₹ Cr', fmt: (v) => num(v), tip: 'Net profit of the latest stored quarter.' },
  { key: 'profitGrowthQtr', label: 'Qtr profit var', fmt: (v) => pct(v), tip: 'Latest quarter’s profit vs the same quarter a year earlier.' },
  { key: 'salesQtrCr', label: 'Sales qtr ₹ Cr', fmt: (v) => num(v), tip: 'Sales (net revenue for lenders) of the latest stored quarter.' },
  { key: 'salesGrowthQtr', label: 'Qtr sales var', fmt: (v) => pct(v), tip: 'Latest quarter’s sales vs the same quarter a year earlier.' },
  { key: 'roce', label: 'ROCE', fmt: (v) => pct(v), tip: 'EBIT ÷ capital employed, latest year. Not meaningful for banks and lenders.' },
];

/** Same-sector companies from the ECONEX universe, on the same definitions as this page. */
export default function PeerTable({ symbol }) {
  const res = useLiveResource(() => stockService.peers(symbol), [symbol]);
  return (
    <Card id="peers" className="scroll-mt-24">
      <CardHeader title="Peer comparison" subtitle={res.data ? `${res.data.data.sector} companies in the ECONEX universe, largest first` : 'Similar companies'} explain="peers" />
      {res.loading && <LoadingState label="Loading peers…" />}
      {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
      {res.data && (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <caption className="sr-only">Peer comparison</caption>
              <thead>
                <tr className="border-b border-white/10 text-xs text-slate-400">
                  <th scope="col" className="py-2 pr-3 text-left font-medium">Company</th>
                  {COLS.map((c) => (
                    <th key={c.key} scope="col" className="whitespace-nowrap px-2 py-2 text-right font-medium">
                      <span className="inline-flex items-center gap-1">{c.label}<InfoTip title={c.label} align="right">{c.tip}</InfoTip></span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {res.data.data.rows.map((r) => (
                  <tr key={r.symbol} className={cn('border-b border-white/5', r.isSelf && 'bg-brand-500/10')}>
                    <th scope="row" className="py-2 pr-3 text-left font-normal">
                      {r.isSelf ? <span className="font-semibold text-slate-100">{r.name ?? r.symbol}</span>
                        : <Link to={`/stocks/${encodeURIComponent(r.symbol)}`} className="text-brand-300 hover:text-brand-200">{r.name ?? r.symbol}</Link>}
                      {r.quarter && <span className="block text-[10px] text-slate-500">latest quarter {monthYear(r.quarter)}</span>}
                    </th>
                    {COLS.map((c) => <td key={c.key} className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-slate-300">{c.fmt(r[c.key])}</td>)}
                  </tr>
                ))}
                <tr className="text-slate-400">
                  <th scope="row" className="py-2 pr-3 text-left font-medium">Median: {res.data.data.rows.length} companies</th>
                  {COLS.map((c) => <td key={c.key} className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{c.fmt(res.data.data.median[c.key])}</td>)}
                </tr>
              </tbody>
            </table>
          </div>
          <DataFooter meta={res.data.meta} />
        </>
      )}
    </Card>
  );
}
