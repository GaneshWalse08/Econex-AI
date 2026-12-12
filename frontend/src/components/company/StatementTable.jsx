import { cn } from '../../utils/cn.js';
import InfoTip from './InfoTip.jsx';
import { formatCell } from './format.js';

/**
 * One financial statement: rows = line items (with their formula on hover), columns = periods.
 * `value(col, row)` returns the raw number; units come from `unit` (₹ crore by default).
 * The first column stays in place while the periods scroll sideways on small screens.
 * A row with no number in ANY period (the provider does not publish that line) is left out instead of
 * showing a row of dashes. EPS and other per-share rows are labelled in the reporting currency.
 */
export default function StatementTable({ caption, columns, rows: allRows, value, unit, currency = 'INR', highlightLast = false }) {
  const rows = allRows
    .filter((r) => columns.some((c) => typeof value(c, r) === 'number'))
    .map((r) => (currency && currency !== 'INR' && r.label.includes('₹') ? { ...r, label: r.label.replace('₹', currency) } : r));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-white/10 text-xs text-slate-400">
            <th scope="col" className="sticky left-0 z-10 bg-ink-800 py-2 pr-4 text-left font-medium"><span className="sr-only">Line item</span></th>
            {columns.map((c, i) => (
              <th key={c.key} scope="col" className={cn('whitespace-nowrap px-3 py-2 text-right font-medium', highlightLast && i === columns.length - 1 && 'text-slate-200')}>
                {c.label}
                {c.note && <span className="block text-[10px] font-normal text-slate-500">{c.note}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.key}-${r.label}`} className={cn('border-b border-white/5', r.bold && 'bg-white/[0.02]')}>
              <th scope="row" className={cn('sticky left-0 z-10 whitespace-nowrap bg-ink-800 py-2 pr-4 text-left font-normal', r.bold ? 'font-semibold text-slate-100' : r.muted ? 'text-slate-500' : 'text-slate-300')}>
                <span className="inline-flex items-center gap-1.5">
                  {r.label}
                  <InfoTip title={r.label}>
                    <span className="block font-medium text-slate-100">{r.formula}</span>
                    <span className="mt-1 block text-slate-400">{r.plain}</span>
                  </InfoTip>
                </span>
              </th>
              {columns.map((c) => {
                const v = value(c, r);
                return (
                  <td key={c.key} className={cn('whitespace-nowrap px-3 py-2 text-right tabular-nums', r.bold ? 'font-semibold text-slate-100' : r.muted ? 'text-slate-500' : 'text-slate-300')}>
                    {formatCell(v, r.kind, unit)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
