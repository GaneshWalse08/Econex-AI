import { Bar, BarChart, Cell, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { chartColors } from '../../charts/theme.js';
import { formatCell, monthYear } from './format.js';

function Tip({ active, payload, unit, title }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-lg border border-white/10 bg-ink-950 px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold text-slate-100">{p.label}</p>
      <p className="text-slate-300">{title}: <span className="tabular-nums">{formatCell(p.value, 'money', unit)} {unit.short}</span></p>
      {p.yoy != null && <p className="text-slate-400">vs same quarter last year: <span className="tabular-nums">{p.yoy >= 0 ? '+' : '−'}{Math.abs(p.yoy * 100).toFixed(1)}%</span></p>}
    </div>
  );
}

/** One measure across quarters: one colour, values labelled on top, hover for the year-on-year change. */
function OneChart({ title, data, unit, color }) {
  const shown = data.filter((d) => d.value != null);
  if (!shown.length) return null;
  return (
    <figure className="rounded-lg border border-white/5 bg-ink-900/60 px-3 pb-2 pt-3">
      <figcaption className="mb-1 text-xs font-medium text-slate-200">{title} <span className="font-normal text-slate-500">({unit.label})</span></figcaption>
      <div style={{ height: 180 }}>
        <ResponsiveContainer>
          <BarChart data={shown} margin={{ top: 18, right: 4, bottom: 0, left: 4 }} barCategoryGap="28%">
            <XAxis dataKey="label" tick={{ fill: chartColors.axis, fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis hide domain={[(min) => Math.min(0, min), 'auto']} />
            <ReferenceLine y={0} stroke={chartColors.reference} />
            <Tooltip content={<Tip unit={unit} title={title} />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
            <Bar dataKey="value" radius={[4, 4, 0, 0]} isAnimationActive={false}>
              {shown.map((d) => <Cell key={d.label} fill={d.value < 0 ? chartColors.loss : color} />)}
              <LabelList dataKey="value" position="top" fill={chartColors.text} fontSize={10}
                formatter={(v) => formatCell(v, 'money', unit)} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

const yoy = (quarters, i, get) => {
  const q = quarters[i];
  const end = new Date(q.periodEnd);
  const prev = quarters.find((p) => {
    const d = new Date(p.periodEnd);
    return (end.getUTCFullYear() - d.getUTCFullYear()) * 12 + end.getUTCMonth() - d.getUTCMonth() === 12;
  });
  const a = get(q); const b = prev && get(prev);
  return a == null || b == null || b <= 0 ? null : a / b - 1;
};

/**
 * Revenue and net profit per quarter as two small bar charts side by side. Separate charts (not one
 * chart with two scales) because profit is a small fraction of revenue and would be unreadable.
 */
export default function QuarterBars({ quarters, financial, unit }) {
  const salesOf = (q) => (financial ? q.pl?.netRevenue : q.pl?.sales) ?? null;
  const profitOf = (q) => q.pl?.netProfit ?? null;
  const rows = (get) => quarters.map((q, i) => ({ label: monthYear(q.periodEnd), value: get(q), yoy: yoy(quarters, i, get) }));
  return (
    <div className="mb-5 grid gap-3 md:grid-cols-2">
      <OneChart title={financial ? 'Net revenue' : 'Revenue (sales)'} data={rows(salesOf)} unit={unit} color={chartColors.series[0]} />
      <OneChart title="Net profit" data={rows(profitOf)} unit={unit} color={chartColors.series[2]} />
    </div>
  );
}
