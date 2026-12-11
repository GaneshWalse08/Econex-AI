import { Link } from 'react-router';
import { formatIndianCompact, formatPrice, formatRupeeCompact } from '../../utils/format.js';
import Term from '../help/Term.jsx';
import Change from './Change.jsx';
import Sparkline from './Sparkline.jsx';

/** Gainers / losers / most-active table with every field required by Module 1. */
export default function MoversTable({ rows, compact = false, caption }) {
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className={`w-full text-sm ${compact ? 'min-w-[520px]' : 'min-w-[640px]'}`}>
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
            <th className="px-5 py-2 font-medium">Company</th>
            <th className="px-2 py-2 text-right font-medium"><Term k="price" align="right">Price (₹)</Term></th>
            {!compact && <th className="px-2 py-2 text-right font-medium"><Term k="prevClose" align="right">Prev close</Term></th>}
            <th className="px-2 py-2 text-right font-medium"><Term k="change" align="right">Change</Term></th>
            <th className="px-2 py-2 text-right font-medium"><Term k="volume" align="right">Volume</Term></th>
            {!compact && <th className="px-2 py-2 font-medium">Sector</th>}
            {!compact && <th className="px-2 py-2 text-right font-medium"><Term k="marketCap" align="right">Mkt cap</Term></th>}
            <th className="px-5 py-2 text-right font-medium"><Term k="sparkline" align="right">30-session trend</Term></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {rows.map((r) => (
            <tr key={r.symbol} className="hover:bg-white/[0.02]">
              <td className="px-5 py-2.5">
                <Link to={`/stocks/${encodeURIComponent(r.symbol)}`} className="group block">
                  <span className="font-medium text-slate-100 group-hover:text-brand-300">{r.symbol}</span>
                  <span className="ml-1.5 text-[10px] text-slate-500">{r.exchange ?? 'NSE'}</span>
                  <span className={`block truncate text-xs text-slate-500 ${compact ? 'max-w-[170px]' : 'max-w-[220px]'}`} title={r.name}>{r.name}</span>
                </Link>
              </td>
              <td className="px-2 py-2.5 text-right tabular-nums text-slate-100">{formatPrice(r.last)}</td>
              {!compact && <td className="px-2 py-2.5 text-right tabular-nums text-slate-400">{formatPrice(r.prevClose)}</td>}
              <td className="px-2 py-2.5 text-right"><Change pct={r.changePct} abs={compact ? undefined : r.change} /></td>
              <td className="px-2 py-2.5 text-right tabular-nums text-slate-300">{formatIndianCompact(r.volume)}</td>
              {!compact && <td className="px-2 py-2.5 text-xs text-slate-400">{r.sector}</td>}
              {!compact && <td className="px-2 py-2.5 text-right tabular-nums text-slate-400">{formatRupeeCompact(r.marketCap)}</td>}
              <td className="px-5 py-2.5"><div className="flex justify-end"><Sparkline values={r.sparkline} /></div></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
