import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { CartesianGrid, Cell, LabelList, Pie, PieChart, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts';
import { chartColors } from '../../charts/theme.js';
import Term from '../help/Term.jsx';
import { GOALS, METHODS, pct } from '../../content/portfolioReadings.js';
import { portfolioService } from '../../services/portfolio.service.js';
import { cn } from '../../utils/cn.js';
import { formatDateIST, formatNumber, formatRupee } from '../../utils/format.js';

/** Module 9: the parts of "Improve a saved portfolio". Every number comes from the ML service; nothing is computed here but sums. */
const rupees = (v) => (typeof v === 'number' ? `₹${formatNumber(v, 0)}` : '—');
const TH = ({ children, left, className }) => <th className={cn('px-2 py-2 font-medium first:pl-0 last:pr-0', left ? 'text-left' : 'text-right', className)}>{children}</th>;
const TD = ({ children, left, className }) => <td className={cn('px-2 py-2 tabular-nums first:pl-0 last:pr-0', left ? 'text-left' : 'text-right', className)}>{children}</td>;
const SLICES = 5; // the 5 biggest business types get their own colour; the rest are "Other" (never a generated colour)

/** One colour per business type, the same in both donuts: ordered by the larger of its two weights. */
export function sectorColours(before = [], after = []) {
  const w = {};
  for (const s of [...before, ...after]) w[s.sector] = Math.max(w[s.sector] ?? 0, s.weight);
  const order = Object.entries(w).sort((a, b) => b[1] - a[1]).map(([s]) => s);
  const many = order.length > SLICES + 1;
  const colour = Object.fromEntries(order.map((s, i) => [s, many && i >= SLICES ? null : chartColors.categorical[i]]));
  return { colour, order };
}

function fold(sectors, colour) {
  const out = [];
  let other = 0;
  for (const s of sectors) {
    if (colour[s.sector]) out.push({ name: s.sector, value: s.weight, fill: colour[s.sector] });
    else other += s.weight;
  }
  if (other > 0) out.push({ name: 'Other business types', value: other, fill: chartColors.other });
  return out;
}

function DonutTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return <div className="rounded-lg border border-white/10 bg-ink-950 px-3 py-2 text-xs text-slate-200 shadow-lg">{p.name}: <span className="tabular-nums">{pct(p.value, 1)}</span></div>;
}

function Donut({ title, slices }) {
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 text-center text-xs font-medium text-slate-300">{title}</figcaption>
      <div className="h-44" role="img" aria-label={`${title}: ${slices.map((s) => `${s.name} ${pct(s.value, 0)}`).join(', ')}`}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={slices} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="88%" stroke={chartColors.surface} strokeWidth={2} isAnimationActive={false}>
              {slices.map((s) => <Cell key={s.name} fill={s.fill} />)}
            </Pie>
            <Tooltip content={<DonutTip />} />
          </PieChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

/** Money per business type before and after, as two donuts with one shared legend (names and both percentages). */
export function SectorDonuts({ before, after }) {
  const { colour, order } = sectorColours(before ?? [], after);
  const b = Object.fromEntries((before ?? []).map((s) => [s.sector, s.weight]));
  const a = Object.fromEntries(after.map((s) => [s.sector, s.weight]));
  const rows = order.map((s) => ({ sector: s, fill: colour[s] ?? chartColors.other, before: b[s] ?? 0, after: a[s] ?? 0 }));
  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        {before && <Donut title="Today" slices={fold(before, colour)} />}
        <Donut title="After the change" slices={fold(after, colour)} />
      </div>
      <table className="mt-2 w-full text-xs">
        <caption className="sr-only">Money per business type, today and after the change</caption>
        <thead><tr className="text-[11px] text-slate-500"><TH left>Business type</TH><TH>Today</TH><TH>After</TH></tr></thead>
        <tbody className="divide-y divide-white/5 text-slate-300">
          {rows.map((r) => (
            <tr key={r.sector}>
              <TD left><span className="inline-flex items-center gap-2"><span className="size-2.5 shrink-0 rounded-sm" style={{ background: r.fill }} aria-hidden />{r.sector}</span></TD>
              <TD>{pct(r.before, 0)}</TD><TD>{pct(r.after, 0)}</TD>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const FACTS = [
  ['Ups and downs a year', 'upsAndDowns', (f) => pct(f.volatility, 1), 'lower'],
  ['Worst fall, last 3 years', 'worstFall', (f) => pct(f.worstFall, 1), 'higher'],
  ['ESG score', 'esgScore', (f) => (f.esgScore == null ? '—' : f.esgScore.toFixed(1)), 'higher'],
  ['Most in one stock', 'stockLimit', (f) => pct(f.largest, 1), 'lower'],
  ['Shares held', null, (f) => String(f.holdings), null],
];

/** Past facts before and after, with a plain word for the direction of each change. */
export function BeforeAfterTable({ before, after }) {
  const key = { 'Ups and downs a year': 'volatility', 'Worst fall, last 3 years': 'worstFall', 'ESG score': 'esgScore', 'Most in one stock': 'largest' };
  const word = (label, good) => {
    const k = key[label];
    if (!k || !before || before[k] == null || after[k] == null || !good) return null;
    const d = after[k] - before[k];
    if (Math.abs(d) < (k === 'esgScore' ? 0.5 : 0.005)) return <span className="text-slate-500">about the same</span>;
    const better = good === 'lower' ? d < 0 : d > 0;
    return <span className={better ? 'text-gain' : 'text-amber-300'}>{better ? '▲ better' : '▼ worse'}</span>;
  };
  return (
    <table className="w-full text-xs">
      <caption className="sr-only">Past facts, today and after the change</caption>
      <thead><tr className="text-[11px] text-slate-500"><TH left>From past prices</TH><TH>Today</TH><TH>After</TH><TH>Change</TH></tr></thead>
      <tbody className="divide-y divide-white/5 text-slate-300">
        {FACTS.map(([label, term, fmt, good]) => (
          <tr key={label}>
            <TD left>{term ? <Term k={term}>{label}</Term> : label}</TD>
            <TD>{before ? fmt(before) : '—'}</TD><TD className="font-semibold text-slate-100">{fmt(after)}</TD><TD>{word(label, good)}</TD>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const ACTION = { sell: { word: 'Sell', cls: 'text-loss' }, buy: { word: 'Buy', cls: 'text-gain' }, keep: { word: 'Keep', cls: 'text-slate-500' } };

/** Whole shares to sell and buy, sells first. */
export function TradesTable({ d }) {
  const total = d.total;
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[600px] text-xs">
          <caption className="pb-2 text-left text-slate-400">At the latest closing prices ({formatDateIST(d.pricesAsOf)}). Nothing is bought or sold by ECONEX.</caption>
          <thead>
            <tr className="text-[11px] text-slate-500"><TH left>Company</TH><TH>Action</TH><TH>Shares now</TH><TH>Shares after</TH><TH>Price</TH><TH>Amount</TH><TH>Of the money: now → after</TH></tr>
          </thead>
          <tbody className="divide-y divide-white/5 text-slate-200">
            {d.trades.map((t) => (
              <tr key={t.symbol}>
                <TD left>
                  <Link to={`/stocks/${encodeURIComponent(t.symbol)}`} className="font-medium text-slate-100 hover:text-sky-200">{t.name ?? t.symbol}</Link>
                  <span className="block text-[11px] text-slate-500">{t.symbol}{d.sectors?.[t.symbol] ? ` · ${d.sectors[t.symbol]}` : ''}</span>
                </TD>
                <TD className={cn('font-semibold', ACTION[t.action].cls)}>{ACTION[t.action].word}{t.change ? ` ${formatNumber(Math.abs(t.change), 0)}` : ''}</TD>
                <TD>{formatNumber(t.before, 0)}</TD><TD>{formatNumber(t.after, 0)}</TD><TD>{formatRupee(t.price)}</TD>
                <TD className={t.value < 0 ? 'text-loss' : t.value > 0 ? 'text-gain' : ''}>{t.value ? `${t.value < 0 ? '−' : '+'}${rupees(Math.abs(t.value))}` : '—'}</TD>
                <TD className="text-slate-400">{pct((t.before * t.price) / total, 1)} → {pct((t.after * t.price) / total, 1)}</TD>
              </tr>
            ))}
            <tr><TD left className="text-slate-400">Cash</TD><TD /><TD /><TD /><TD /><TD>{rupees(d.cash + d.extra)} → {rupees(d.after.cash)}</TD><TD className="text-slate-400">{pct((d.cash + d.extra) / total, 1)} → {pct(d.after.cash / total, 1)}</TD></tr>
          </tbody>
        </table>
      </div>
      <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-3">
        <div className="rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2"><dt className="text-slate-500">Sold</dt><dd className="tabular-nums text-slate-100">{rupees(d.sold)}</dd></div>
        <div className="rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2"><dt className="text-slate-500">Bought</dt><dd className="tabular-nums text-slate-100">{rupees(d.bought)}</dd></div>
        <div className="rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2">
          <dt className="text-slate-500"><Term k="turnover">Turnover</Term> and cost</dt>
          <dd className="tabular-nums text-slate-100">{pct(d.turnover, 0)} · about {rupees(d.costEstimate)} at {pct(d.costRate, 1)} a trade</dd>
        </div>
      </dl>
    </div>
  );
}

/** Shares flagged by the three rules, each with better-ranked shares of the same business type to try instead. */
export function WeakList({ d, onSwap, onDrop, busy }) {
  if (!d.weak.length) return <p className="text-sm text-slate-300">No share breaks a rule: none carries far more of the risk than of the money, none is above your limit, and none ranks low.</p>;
  return (
    <ul className="space-y-3">
      {d.weak.map((w) => (
        <li key={w.symbol} className="rounded-xl border border-white/5 bg-white/[0.02] p-3 text-xs">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <Link to={`/stocks/${encodeURIComponent(w.symbol)}`} className="text-sm font-semibold text-slate-100 hover:text-sky-200">{w.name ?? w.symbol}</Link>
            <span className="text-slate-400">{w.sector} · {pct(w.weight, 0)} of the money · {pct(w.riskShare, 0)} of the risk</span>
          </div>
          <ul className="mt-2 list-disc space-y-0.5 pl-4 text-amber-200">{w.reasons.map((r) => <li key={r.rule}>{r.text}</li>)}</ul>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {w.alternatives.length > 0 && <span className="text-slate-400">Try instead:</span>}
            {w.alternatives.map((a) => (
              <button key={a.symbol} type="button" disabled={busy} onClick={() => onSwap(w.symbol, a.symbol)}
                className="rounded-lg border border-brand-500/40 px-2.5 py-1 text-brand-200 hover:bg-brand-500/10 disabled:opacity-50">
                {a.name ?? a.symbol} <span className="text-slate-500">(rank {a.rank})</span>
              </button>
            ))}
            {w.alternatives.length === 0 && <span className="text-slate-500">No better-ranked share of this business type is available.</span>}
            <button type="button" disabled={busy} onClick={() => onDrop(w.symbol)} className="rounded-lg border border-white/10 px-2.5 py-1 text-slate-300 hover:border-white/25 disabled:opacity-50">Try without it</button>
          </div>
        </li>
      ))}
      <li className="text-[11px] text-slate-500">Ranks are out of {d.rankedOf} shares in the Recommendations ranking {d.profileUsed ? 'for your investor profile' : 'for an average investor (create an investor profile to use yours)'}.</li>
    </ul>
  );
}

const COLS = [['before', 'Today'], ['after', 'After the change'], ['nifty', 'NIFTY 50']];

/** What the money became over every past 1, 3 and 5-year period: worst, typical and best, next to the NIFTY 50. */
export function OutcomesTable({ outcomes, amount }) {
  const years = Object.keys(outcomes.after.periods);
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-xs">
          <caption className="pb-2 text-left text-slate-400">{rupees(amount)} invested at the start of each past period, {formatDateIST(outcomes.after.from)} to {formatDateIST(outcomes.after.to)}</caption>
          <thead><tr className="text-[11px] text-slate-500"><TH left><Term k="pastPeriods">Held for</Term></TH>{COLS.filter(([k]) => outcomes[k]).map(([k, l]) => <TH key={k}>{l}</TH>)}</tr></thead>
          <tbody className="divide-y divide-white/5 text-slate-200">
            {years.map((y) => (
              <tr key={y}>
                <TD left className="align-top text-slate-300">{y} year{y === '1' ? '' : 's'}<span className="block text-[11px] text-slate-500">{outcomes.after.periods[y].count ? `${outcomes.after.periods[y].count} past periods` : ''}</span></TD>
                {COLS.filter(([k]) => outcomes[k]).map(([k]) => {
                  const p = outcomes[k].periods[y];
                  return (
                    <TD key={k} className="align-top">
                      {p?.count ? (
                        <>
                          <span className={cn('block', k === 'after' && 'font-semibold text-slate-100')}>typical {rupees(p.typical)}</span>
                          <span className="block text-[11px] text-slate-500">worst {rupees(p.worst)} · best {rupees(p.best)}</span>
                          <span className="block text-[11px] text-slate-500">ended below the start in {pct(p.shareBelowStart, 0)}</span>
                        </>
                      ) : <span className="text-slate-500">Not enough history</span>}
                    </TD>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/[0.05] px-3 py-2 text-[11px] leading-relaxed text-amber-200">
        These are shares chosen today, looked at backwards (<Term k="hindsight">hindsight</Term>). Shares that rose a lot are easy to pick afterwards, so these ranges look better than anyone could have earned, and companies that failed are missing (<Term k="survivorship">survivorship</Term>). The past does not promise any of these amounts. The mixes are set back to their weights every day; taxes and trading costs are not included.
      </p>
    </div>
  );
}

const POINT_LABEL = { before: 'Today', after: 'After' };

function FrontierTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-lg border border-white/10 bg-ink-950 px-3 py-2 text-xs text-slate-200 shadow-lg">
      {p.label && <p className="font-semibold text-slate-100">{p.label}</p>}
      <p>Ups and downs: <span className="tabular-nums">{pct(p.risk, 1)}</span> a year</p>
      <p>Past return: <span className="tabular-nums">{pct(p.ret, 1)}</span> a year</p>
    </div>
  );
}

/** The efficient frontier from past data, with today's mix, the new mix and the other methods marked. */
export function FrontierChart({ frontier, goal }) {
  const curve = frontier.curve.map((p) => ({ ...p, label: 'Calmest mix for this past return' }));
  const named = Object.entries(frontier.points).filter(([, v]) => v);
  const others = named.filter(([k]) => !POINT_LABEL[k]).map(([k, v]) => ({ ...v, label: METHODS[k]?.label === 'Return-chasing' ? GOALS.max_sharpe.label : METHODS[k]?.label ?? k }));
  const mine = (k) => named.filter(([n]) => n === k).map(([, v]) => ({ ...v, label: `${POINT_LABEL[k]}${k === 'after' ? ` (${GOALS[goal]?.label})` : ''}` }));
  const all = [...curve, ...named.map(([, v]) => v)];
  const pad = (lo, hi) => [Math.max(0, lo - (hi - lo) * 0.15), hi + (hi - lo) * 0.15];
  const xs = pad(Math.min(...all.map((p) => p.risk)), Math.max(...all.map((p) => p.risk)));
  const ys = pad(Math.min(...all.map((p) => p.ret)), Math.max(...all.map((p) => p.ret)));
  const legend = [['Calmest mix for each past return', chartColors.series[0], 'line'], ['Today', chartColors.series[1], 'dot'], ['After the change', chartColors.series[2], 'dot'], ['Other ways to split', chartColors.other, 'dot']];
  return (
    <figure>
      <figcaption className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">
        {legend.map(([l, c, kind]) => (
          <span key={l} className="inline-flex items-center gap-1.5">
            <span className={kind === 'line' ? 'h-0.5 w-4 rounded' : 'size-2.5 rounded-full'} style={{ background: c }} aria-hidden />{l}
          </span>
        ))}
      </figcaption>
      <div className="h-72" role="img" aria-label={`Efficient frontier from the last ${frontier.years} years. ${named.map(([k, v]) => `${POINT_LABEL[k] ?? k}: ${pct(v.risk, 1)} ups and downs, ${pct(v.ret, 1)} past return`).join('; ')}`}>
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 12, right: 24, bottom: 18, left: 4 }}>
            <CartesianGrid stroke={chartColors.grid} />
            <XAxis type="number" dataKey="risk" domain={xs} tickFormatter={(v) => pct(v, 0)} tick={{ fill: chartColors.axis, fontSize: 11 }} tickLine={false} axisLine={false}
              label={{ value: 'Ups and downs a year (risk)', position: 'insideBottom', offset: -10, fill: chartColors.axis, fontSize: 11 }} />
            <YAxis type="number" dataKey="ret" domain={ys} tickFormatter={(v) => pct(v, 0)} tick={{ fill: chartColors.axis, fontSize: 11 }} tickLine={false} axisLine={false} width={44}
              label={{ value: 'Past return a year', angle: -90, position: 'insideLeft', fill: chartColors.axis, fontSize: 11, dy: 50 }} />
            <ZAxis range={[60, 60]} />
            <Tooltip content={<FrontierTip />} cursor={{ stroke: chartColors.reference }} />
            <Scatter data={curve} line={{ stroke: chartColors.series[0], strokeWidth: 2 }} shape={() => null} isAnimationActive={false} />
            <Scatter data={others} fill={chartColors.other} isAnimationActive={false}>
              <LabelList dataKey="label" position="right" fill={chartColors.textMuted} fontSize={10} />
            </Scatter>
            <Scatter data={mine('before')} fill={chartColors.series[1]} stroke={chartColors.surface} strokeWidth={2} isAnimationActive={false}>
              <LabelList dataKey="label" position="top" fill={chartColors.text} fontSize={11} />
            </Scatter>
            <Scatter data={mine('after')} fill={chartColors.series[2]} stroke={chartColors.surface} strokeWidth={2} isAnimationActive={false}>
              <LabelList dataKey="label" position="bottom" fill={chartColors.text} fontSize={11} />
            </Scatter>
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Mixes: ups and downs and past return a year</caption>
        <tbody>{named.map(([k, v]) => <tr key={k}><th>{POINT_LABEL[k] ?? METHODS[k]?.label ?? k}</th><td>{pct(v.risk, 1)}</td><td>{pct(v.ret, 1)}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}

/** Keep the result: as a new portfolio, or by replacing the shares of the saved one (which restarts its record). */
export function KeepResult({ d, settings }) {
  const navigate = useNavigate();
  const [name, setName] = useState(`${d.portfolio.name} (${GOALS[d.goal]?.label ?? d.goal})`.slice(0, 60));
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const holdings = d.after.holdings.map(({ symbol, shares }) => ({ symbol, shares }));
  const act = async (which) => {
    setBusy(which); setError(null);
    try {
      if (which === 'new') {
        const res = await portfolioService.create({ name, source: 'optimizer', method: d.goal, cash: d.after.cash, settings, holdings });
        navigate(`/portfolios/${res.data._id}`);
      } else {
        await portfolioService.update(d.portfolio.id, { holdings, cash: d.after.cash });
        navigate(`/portfolios/${d.portfolio.id}`);
      }
    } catch (e) { setError(e.message); setBusy(null); }
  };
  return (
    <div className="space-y-4 text-xs">
      <form onSubmit={(e) => { e.preventDefault(); act('new'); }} className="flex flex-wrap items-end gap-2">
        <label className="block min-w-0 flex-1 sm:max-w-xs">
          <span className="mb-1 block text-slate-400">Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required
            className="w-full rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none" />
        </label>
        <button type="submit" disabled={Boolean(busy) || !name.trim()} className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-ink-950 hover:bg-brand-400 disabled:opacity-50">
          {busy === 'new' ? 'Saving…' : 'Save as a new portfolio'}
        </button>
      </form>
      <div className="border-t border-white/5 pt-3">
        {!sure ? (
          <button type="button" onClick={() => setSure(true)} className="rounded-lg border border-white/10 px-3 py-1.5 text-slate-200 hover:border-white/25">Replace the shares of “{d.portfolio.name}”</button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-amber-200">Its “since saved” record will restart from the latest trading day. Continue?</span>
            <button type="button" disabled={Boolean(busy)} onClick={() => act('replace')} className="rounded-lg bg-amber-400/90 px-3 py-1.5 font-semibold text-ink-950 hover:bg-amber-300 disabled:opacity-50">{busy === 'replace' ? 'Replacing…' : 'Yes, replace'}</button>
            <button type="button" onClick={() => setSure(false)} className="rounded-lg border border-white/10 px-3 py-1.5 text-slate-300">Cancel</button>
          </div>
        )}
      </div>
      {error && <p role="alert" className="text-loss">{error}</p>}
      <p className="text-[11px] text-slate-500">Saving keeps a record to follow. Nothing is bought or sold.</p>
    </div>
  );
}
