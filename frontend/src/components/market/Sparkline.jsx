import { chartColors } from '../../charts/theme.js';
import { formatPrice } from '../../utils/format.js';

/** Tiny trend line (last ~30 sessions). Colour = direction over the window; title gives values. */
export default function Sparkline({ values = [], width = 96, height = 28 }) {
  const pts = values.filter((v) => typeof v === 'number');
  if (pts.length < 2) return <span className="text-xs text-slate-600">—</span>;
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const step = width / (pts.length - 1);
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${(i * step).toFixed(1)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(1)}`).join(' ');
  const up = pts.at(-1) >= pts[0];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${pts.length}-session trend from ${formatPrice(pts[0])} to ${formatPrice(pts.at(-1))}`}>
      <title>{`${pts.length} sessions: ${formatPrice(pts[0])} → ${formatPrice(pts.at(-1))}`}</title>
      <path d={d} fill="none" stroke={up ? chartColors.gain : chartColors.loss} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
