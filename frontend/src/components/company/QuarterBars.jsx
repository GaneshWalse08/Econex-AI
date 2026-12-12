import { Bar, BarChart, CartesianGrid, Cell, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { chartColors } from '../../charts/theme.js';
import { formatCell, monthYear } from './format.js';

const pct = (v) => (v == null ? null : `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(1)}%`);

function Tip({ active, payload, unit, salesLabel }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  const money = (v) => (v == null ? '—' : `${formatCell(v, 'money', unit)} ${unit.short}`);
  const margin = p.sales && p.profit != null ? p.profit / p.sales : null;
  return (
    <div className="rounded-lg border border-white/10 bg-ink-950 px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold text-slate-100">{p.label}</p>
      <p className="flex items-center gap-1.5 text-slate-300">
        <span className="size-2 rounded-sm" style={{ background: chartColors.series[0] }} aria-hidden />
        {salesLabel}: <span className="tabular-nums">{money(p.sales)}</span>
        {p.salesYoy != null && <span className="text-slate-500">({pct(p.salesYoy)} vs a year ago)</span>}
      </p>
      <p className="flex items-center gap-1.5 text-slate-300">
        <span className="size-2 rounded-sm" style={{ background: chartColors.series[2] }} aria-hidden />
        Net profit: <span className="tabular-nums">{money(p.profit)}</span>
        {p.profitYoy != null && <span className="text-slate-500">({pct(p.profitYoy)} vs a year ago)</span>}
      </p>
      {margin != null && <p className="mt-1 text-slate-400">Profit kept from each ₹100 of {salesLabel.toLowerCase()}: ₹{(margin * 100).toFixed(1)}</p>}
    </div>
  );
}

/** Same quarter one year earlier, only when it is exactly 12 months before. */
const yoy = (quarters, q, get) => {
  const end = new Date(q.periodEnd);
  const prev = quarters.find((p) => {
    const d = new Date(p.periodEnd);
    return (end.getUTCFullYear() - d.getUTCFullYear()) * 12 + end.getUTCMonth() - d.getUTCMonth() === 12;
  });
  const a = get(q); const b = prev && get(prev);
  return a == null || b == null || b <= 0 ? null : a / b - 1;
};

/**
 * Revenue and net profit for each quarter, side by side on one ₹ scale (same unit, so one axis).
 * Values are printed on the bars and the hover shows both, their year-on-year change and the margin.
 */
export default function QuarterBars({ quarters, financial, unit }) {
  const salesOf = (q) => (financial ? q.pl?.netRevenue : q.pl?.sales) ?? null;
  const profitOf = (q) => q.pl?.netProfit ?? null;
  const salesLabel = financial ? 'Net revenue' : 'Revenue';
  const data = quarters
    .map((q) => ({
      label: monthYear(q.periodEnd), sales: salesOf(q), profit: profitOf(q),
      salesYoy: yoy(quarters, q, salesOf), profitYoy: yoy(quarters, q, profitOf),
    }))
    .filter((d) => d.sales != null || d.profit != null);
  if (!data.length) return null;
  const label = (v) => (v == null ? '' : formatCell(v, 'money', unit));
  return (
    <figure className="mb-5 rounded-lg border border-white/5 bg-ink-900/60 px-3 pb-2 pt-3">
      <figcaption className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-slate-200">{salesLabel} vs net profit <span className="font-normal text-slate-500">({unit.label})</span></span>
        <span className="flex items-center gap-4 text-slate-300">
          <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: chartColors.series[0] }} aria-hidden />{salesLabel}</span>
          <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: chartColors.series[2] }} aria-hidden />Net profit</span>
        </span>
      </figcaption>
      <div style={{ height: 240 }}>
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 20, right: 4, bottom: 0, left: 4 }} barCategoryGap="22%" barGap={2}>
            <CartesianGrid vertical={false} stroke={chartColors.grid} />
            <XAxis dataKey="label" tick={{ fill: chartColors.axis, fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis hide domain={[(min) => Math.min(0, min), 'auto']} />
            <ReferenceLine y={0} stroke={chartColors.reference} />
            <Tooltip content={<Tip unit={unit} salesLabel={salesLabel} />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
            <Bar dataKey="sales" name={salesLabel} fill={chartColors.series[0]} radius={[4, 4, 0, 0]} isAnimationActive={false}>
              <LabelList dataKey="sales" position="top" fill={chartColors.text} fontSize={10} formatter={label} />
            </Bar>
            <Bar dataKey="profit" name="Net profit" radius={[4, 4, 0, 0]} isAnimationActive={false}>
              {data.map((d) => <Cell key={d.label} fill={d.profit < 0 ? chartColors.loss : chartColors.series[2]} />)}
              <LabelList dataKey="profit" position="top" fill={chartColors.text} fontSize={10} formatter={label} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
