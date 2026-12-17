import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { chartColors } from '../../charts/theme.js';
import { formatDateIST, formatNumber, formatPct } from '../../utils/format.js';

const ROLE_COLOR = { stock: chartColors.series[0], market: chartColors.series[1], sector: chartColors.series[2] };
const ROLE_WORD = { stock: 'This share', market: 'Whole market', sector: 'Its sector' };

function Tip({ active, payload, label, lines, base }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-lg border border-white/10 bg-ink-950 px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold text-slate-100">{formatDateIST(label)}</p>
      {lines.map((l) => (
        <p key={l.symbol} className="flex items-center gap-1.5 text-slate-300">
          <span className="h-0.5 w-3 rounded" style={{ background: ROLE_COLOR[l.role] }} aria-hidden />
          {l.name}: <span className="tabular-nums">₹{formatNumber(base, 0)} → ₹{formatNumber(p[l.symbol] * base / 100, base > 100 ? 0 : 1)}</span>
        </p>
      ))}
    </div>
  );
}

/**
 * Pure presentational: stock vs NIFTY 50 vs sector index, all rebased to 100 (one shared scale).
 * `words` renames the roles (a portfolio page calls the first line "Your portfolio"); `base` is the rupee amount 100 stands for.
 */
export default function BenchmarkChart({ data, words = ROLE_WORD, base = 100 }) {
  const { lines, points } = data;
  if (points.length < 2) return <p className="text-sm text-slate-400">Not enough shared trading days in this period to compare.</p>;
  const step = Math.max(1, Math.ceil(points.length / 600));
  const shown = points.filter((_, i) => i % step === 0 || i === points.length - 1);
  return (
    <figure>
      <figcaption className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {lines.map((l) => (
          <span key={l.symbol} className="inline-flex items-center gap-1.5 text-slate-300">
            <span className="h-0.5 w-4 rounded" style={{ background: ROLE_COLOR[l.role] }} aria-hidden />
            <span className="text-slate-500">{words[l.role]}:</span> {l.name}
            <span className={`tabular-nums ${l.changePct >= 0 ? 'text-gain' : 'text-loss'}`}>{l.changePct >= 0 ? '▲' : '▼'} {formatPct(l.changePct, 1)}</span>
          </span>
        ))}
      </figcaption>
      <div className="h-64" role="img" aria-label={`Indexed price: ${lines.map((l) => `${l.name} ${formatPct(l.changePct, 1)}`).join(', ')}`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={shown} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={chartColors.grid} vertical={false} />
            <XAxis dataKey="date" tick={{ fill: chartColors.axis, fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={48}
              tickFormatter={(d) => new Date(d).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })} />
            <YAxis tick={{ fill: chartColors.axis, fontSize: 11 }} tickLine={false} axisLine={false} width={40} domain={['auto', 'auto']} />
            <ReferenceLine y={100} stroke={chartColors.reference} strokeDasharray="3 3" />
            <Tooltip content={<Tip lines={lines} base={base} />} cursor={{ stroke: chartColors.reference }} />
            {lines.map((l) => (
              <Line key={l.symbol} type="monotone" dataKey={l.symbol} name={l.name} stroke={ROLE_COLOR[l.role]} strokeWidth={2}
                dot={false} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Value of ₹100 at the end of the period</caption>
        <tbody>{lines.map((l) => <tr key={l.symbol}><th>{l.name}</th><td>{formatNumber(100 + l.changePct, 1)}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}
