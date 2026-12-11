import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatPct } from '../utils/format.js';
import { chartColors } from './theme.js';

const ORDER = ['1W', '1M', '3M', '6M', '1Y', '3Y', '5Y', 'MAX'];

function Tip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-lg border border-white/10 bg-ink-950 px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold text-slate-100">{p.label} return</p>
      <p className="text-slate-300">Total: <span className="tabular-nums">{formatPct(p.returnPct)}</span></p>
      {p.annualizedPct != null && <p className="text-slate-300">Annualised (CAGR): <span className="tabular-nums">{formatPct(p.annualizedPct)}</span></p>}
      <p className="text-slate-500">From {p.from}</p>
    </div>
  );
}

/** Period returns (adjusted close). Windows without enough history are omitted, never estimated. */
export default function ReturnsBars({ performance }) {
  const data = ORDER.filter((k) => performance?.[k]?.returnPct != null).map((k) => ({ label: k, ...performance[k] }));
  const missing = ORDER.filter((k) => performance?.[k] && performance[k].returnPct == null);
  return (
    <div>
      <div style={{ height: 200 }}>
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 18, right: 8, bottom: 0, left: -18 }} barCategoryGap="25%">
            <XAxis dataKey="label" tick={{ fill: chartColors.axis, fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis hide />
            <ReferenceLine y={0} stroke={chartColors.reference} />
            <Tooltip content={<Tip />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
            <Bar dataKey="returnPct" radius={4} isAnimationActive={false} label={{ position: 'top', fill: chartColors.text, fontSize: 10, formatter: (v) => formatPct(v, 1) }}>
              {data.map((d) => <Cell key={d.label} fill={d.returnPct >= 0 ? chartColors.gain : chartColors.loss} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      {missing.length > 0 && <p className="text-[11px] text-slate-500">Not shown (history too short): {missing.join(', ')}</p>}
    </div>
  );
}
