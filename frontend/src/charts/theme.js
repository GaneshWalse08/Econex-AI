/**
 * Chart colour roles (mirrors index.css tokens; charts libraries need raw hex).
 * Validated with the dataviz skill's validator against the card surface #131a18:
 *  - series 1–3 (blue, orange, aqua): categorical, fixed order, all checks pass
 *  - mark gain/loss: polarity pair, CVD ΔE 12.1 — still always paired with sign/arrow labels
 */
export const chartColors = {
  surface: '#131a18',
  grid: 'rgba(255,255,255,0.05)',
  axis: '#64748b',
  text: '#cbd5e1',
  textMuted: '#94a3b8',
  series: ['#338ced', '#e76624', '#00a888'],
  // Eight-slot categorical order from the dataviz reference palette (dark steps); slots 1–6 validated on #131a18
  // (adjacent CVD ΔE ≥ 10.7, normal ΔE ≥ 20.1, contrast ≥ 3:1). Assign in this order, never cycle; fold the rest into "Other".
  categorical: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#9887ef'],
  other: '#64748b',
  gain: '#10b981',
  loss: '#d03a3c',
  neutralBand: 'rgba(148,163,184,0.55)',
  reference: 'rgba(148,163,184,0.35)',
  volume: 'rgba(147,197,253,0.38)', // light tint of series 1: recessive bars behind the price line
};
