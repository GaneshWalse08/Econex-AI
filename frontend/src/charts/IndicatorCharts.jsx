import { Area, AreaChart, Bar, CartesianGrid, Cell, ComposedChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatNumber, formatPct } from '../utils/format.js';
import { chartColors } from './theme.js';

const axisProps = { tick: { fill: chartColors.axis, fontSize: 10 }, axisLine: false, tickLine: false };

function Tip({ active, payload, label, rows }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-white/10 bg-ink-950 px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 text-slate-400">{label}</p>
      {rows.map(({ key, name, fmt = formatNumber, color }) => {
        const v = payload[0].payload[key];
        return (
          <p key={key} className="flex items-center gap-1.5 text-slate-200">
            <span className="size-2 rounded-full" style={{ background: color }} aria-hidden />
            {name}: <span className="tabular-nums">{v == null ? '—' : fmt(v)}</span>
          </p>
        );
      })}
    </div>
  );
}

const Frame = ({ title, subtitle, children, height = 150 }) => (
  <div>
    <p className="text-xs font-medium text-slate-300">{title} <span className="font-normal text-slate-500">{subtitle}</span></p>
    <div style={{ height }} className="mt-1">{children}</div>
  </div>
);

export function RsiChart({ rows }) {
  return (
    <Frame title="RSI: how fast the price moved" subtitle="· 0–100; above 70 = very fast rise, below 30 = very fast fall">
      <ResponsiveContainer>
        <LineChart data={rows} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
          <CartesianGrid stroke={chartColors.grid} vertical={false} />
          <XAxis dataKey="date" {...axisProps} minTickGap={48} />
          <YAxis domain={[0, 100]} ticks={[30, 50, 70]} {...axisProps} />
          <ReferenceLine y={70} stroke={chartColors.reference} strokeDasharray="4 4" />
          <ReferenceLine y={30} stroke={chartColors.reference} strokeDasharray="4 4" />
          <Tooltip content={<Tip rows={[{ key: 'rsi14', name: 'RSI', color: chartColors.series[0] }]} />} />
          <Line dataKey="rsi14" stroke={chartColors.series[0]} strokeWidth={2} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </Frame>
  );
}

export function MacdChart({ rows }) {
  return (
    <Frame title="MACD: momentum" subtitle="· is the price gaining or losing speed?">
      <ResponsiveContainer>
        <ComposedChart data={rows} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
          <CartesianGrid stroke={chartColors.grid} vertical={false} />
          <XAxis dataKey="date" {...axisProps} minTickGap={48} />
          <YAxis {...axisProps} tickFormatter={(v) => formatNumber(v, 1)} />
          <ReferenceLine y={0} stroke={chartColors.reference} />
          <Tooltip content={<Tip rows={[
            { key: 'macd', name: 'MACD', color: chartColors.series[0] },
            { key: 'signal', name: 'Signal', color: chartColors.series[1] },
            { key: 'hist', name: 'Histogram', color: chartColors.reference },
          ]} />} />
          <Bar dataKey="hist" isAnimationActive={false}>
            {rows.map((r) => <Cell key={r.date} fill={(r.hist ?? 0) >= 0 ? chartColors.gain : chartColors.loss} fillOpacity={0.6} />)}
          </Bar>
          <Line dataKey="macd" stroke={chartColors.series[0]} strokeWidth={2} dot={false} isAnimationActive={false} />
          <Line dataKey="signal" stroke={chartColors.series[1]} strokeWidth={2} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
      <p className="sr-only">Legend: MACD line blue, signal line orange.</p>
    </Frame>
  );
}

export function DrawdownChart({ rows }) {
  return (
    <Frame title="Drawdown" subtitle="· how far below its best price (%)">
      <ResponsiveContainer>
        <AreaChart data={rows} margin={{ top: 4, right: 8, bottom: 0, left: -10 }}>
          <CartesianGrid stroke={chartColors.grid} vertical={false} />
          <XAxis dataKey="date" {...axisProps} minTickGap={48} />
          <YAxis {...axisProps} tickFormatter={(v) => `${v.toFixed(0)}%`} />
          <Tooltip content={<Tip rows={[{ key: 'drawdownPct', name: 'Drawdown', color: chartColors.loss, fmt: (v) => formatPct(v) }]} />} />
          <Area dataKey="drawdownPct" stroke={chartColors.loss} strokeWidth={2} fill={chartColors.loss} fillOpacity={0.15} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </Frame>
  );
}
