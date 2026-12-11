import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { chartColors } from '../../charts/theme.js';
import { formatPct } from '../../utils/format.js';

function SectorTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const s = payload[0].payload;
  return (
    <div className="rounded-lg border border-white/10 bg-ink-950 px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold text-slate-100">{s.sector}</p>
      <p className="text-slate-300">Universe avg (equal-weighted): <span className="tabular-nums">{formatPct(s.avgChangePct)}</span></p>
      {s.indexSymbol && <p className="text-slate-300">Sector index {s.indexSymbol}: <span className="tabular-nums">{formatPct(s.indexChangePct)}</span></p>}
      <p className="text-slate-400">▲ {s.advances} · ▼ {s.declines} of {s.count}</p>
    </div>
  );
}

/** Diverging horizontal bars: % change by sector, zero baseline, signed value labels. */
export default function SectorBars({ sectors }) {
  const height = Math.max(220, sectors.length * 26);
  // Pad the domain on both sides so the outside value label ("−2.89%") of the longest negative bar
  // has room before the category axis instead of colliding with the sector name.
  const values = sectors.map((s) => s.avgChangePct ?? 0);
  const span = Math.max(...values, 0) - Math.min(...values, 0) || 1;
  const pad = span * 0.18;
  const domain = [Math.min(...values, 0) - (Math.min(...values) < 0 ? pad : 0), Math.max(...values, 0) + pad];
  return (
    <div style={{ height }} role="img" aria-label="Sector performance bar chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={sectors} layout="vertical" margin={{ top: 4, right: 56, bottom: 4, left: 8 }} barCategoryGap={4}>
          <XAxis type="number" hide domain={domain} />
          <YAxis type="category" dataKey="sector" width={170} tick={{ fill: chartColors.textMuted, fontSize: 11 }} axisLine={false} tickLine={false} />
          <ReferenceLine x={0} stroke={chartColors.reference} />
          <Tooltip content={<SectorTooltip />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
          <Bar dataKey="avgChangePct" radius={4} isAnimationActive={false}
            label={({ x, y, width, height: h, value }) => {
              const neg = value < 0; // label outside the bar end: left of negative bars, right of positive
              const end = neg ? Math.min(x, x + width) : Math.max(x, x + width);
              return <text x={end + (neg ? -6 : 6)} y={y + h / 2} dy={4} textAnchor={neg ? 'end' : 'start'} fill={chartColors.text} fontSize={11}>{formatPct(value)}</text>;
            }}>
            {sectors.map((s) => <Cell key={s.sector} fill={s.avgChangePct >= 0 ? chartColors.gain : chartColors.loss} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
