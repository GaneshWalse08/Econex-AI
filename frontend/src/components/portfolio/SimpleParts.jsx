import { Check } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { chartColors } from '../../charts/theme.js';
import { CHOICES, changeReason } from '../../content/portfolioReadings.js';
import { portfolioService } from '../../services/portfolio.service.js';
import { cn } from '../../utils/cn.js';
import { formatNumber } from '../../utils/format.js';

/** Module 9, the simple view: what to change, why, and what the portfolio would look like. Details live elsewhere. */
const rupees = (v) => (typeof v === 'number' ? `₹${formatNumber(v, 0)}` : '—');
const shares = (n) => `${formatNumber(n, 0)} ${n === 1 ? 'share' : 'shares'}`;
const short = (t) => (t.name ?? t.symbol).replace(/\s+(Limited|Ltd\.?)$/i, '');
const Company = ({ symbol, name }) => <Link to={`/stocks/${encodeURIComponent(symbol)}`} className="font-medium text-slate-100 hover:text-sky-200">{short({ name, symbol })}</Link>;

/** Big buttons with one plain sentence each. `errors` = {key: why it is not possible}. */
export function ChoiceCards({ options, value, onChange, label, names = 'goal', errors = {}, disabled }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('grid gap-3', options.length > 3 ? 'sm:grid-cols-2 xl:grid-cols-4' : 'sm:grid-cols-3')}>
      {options.map((k) => {
        const on = value === k;
        return (
          <button key={k} type="button" role="radio" aria-checked={on} aria-label={CHOICES[k][names]} disabled={disabled || Boolean(errors[k])} onClick={() => onChange(k)}
            className={cn('rounded-xl border p-3 text-left transition-colors disabled:opacity-50', on ? 'border-brand-500/70 bg-brand-500/10' : 'border-white/10 hover:border-white/25')}>
            <span className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-100">{CHOICES[k][names]}{on && <Check className="size-4 text-brand-300" aria-hidden />}</span>
            <span className="mt-1 block text-xs leading-relaxed text-slate-400">{errors[k] ?? CHOICES[k].plain}</span>
          </button>
        );
      })}
    </div>
  );
}

const FIRST = 5; // one extra row is shown rather than hidden
const More = ({ open, n, what, onClick }) => <button type="button" aria-expanded={open} onClick={onClick} className="mt-3 text-xs font-medium text-sky-300 hover:text-sky-200">{open ? 'Show fewer' : `Show all ${n} ${what}`}</button>;

/** Each sell and buy with its reason. The biggest changes first. */
export function Changes({ d }) {
  const [all, setAll] = useState(false);
  const moves = d.trades.filter((t) => t.action !== 'keep').sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const same = d.trades.filter((t) => t.action === 'keep');
  // Sells first: their money pays for the buys.
  const shown = [...(all || moves.length <= FIRST + 1 ? moves : moves.slice(0, FIRST))].sort((a, b) => (a.action === b.action ? 0 : a.action === 'sell' ? -1 : 1));
  if (!moves.length) return <p className="text-sm text-slate-300">Nothing to sell or buy.</p>;
  return (
    <div>
      <ul className="space-y-2" aria-label="Changes to make">
        {shown.map((t) => {
          const sell = t.action === 'sell';
          return (
            <li key={t.symbol} className="flex gap-3 rounded-xl border border-white/5 bg-white/[0.02] p-3">
              <span className={cn('mt-0.5 h-fit w-12 shrink-0 rounded-md py-1 text-center text-xs font-bold', sell ? 'bg-loss/15 text-loss' : 'bg-gain/15 text-gain')}>{sell ? 'SELL' : 'BUY'}</span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                  <span><Company symbol={t.symbol} name={t.name} /> <span className="text-slate-300">· {t.after === 0 ? `all ${shares(t.before)}` : shares(Math.abs(t.change))}</span></span>
                  <span className="tabular-nums text-slate-200">{sell ? 'you get' : 'you pay'} about {rupees(Math.abs(t.value))}</span>
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-400"><span className="font-medium text-slate-300">Why: </span>{changeReason(t, d)}</p>
              </div>
            </li>
          );
        })}
      </ul>
      {moves.length > FIRST + 1 && <More open={all} n={moves.length} what="changes" onClick={() => setAll(!all)} />}
      <p className="mt-3 text-xs leading-relaxed text-slate-400">
        {same.length > 0 && `No change: ${same.map(short).join(', ')}. `}
        Trading costs: about {rupees(d.costEstimate)}. Tax on profits is not included.
      </p>
    </div>
  );
}

const COLOURS = chartColors.categorical.length;
const LIMIT = 8;

/** One colour per company, the same in both circles: the biggest companies first, the rest share grey. */
export function companyColours(...lists) {
  const most = {};
  for (const h of lists.flat()) most[h.symbol] = Math.max(most[h.symbol] ?? 0, h.value);
  const order = Object.keys(most).sort((a, b) => most[b] - most[a]);
  return { order, colour: Object.fromEntries(order.map((x, i) => [x, chartColors.categorical[i] ?? chartColors.other])) };
}

/** Whole percentages that add up to exactly 100: round down, then give the missing points to the largest remainders. */
export function wholePercents(values) {
  const sum = values.reduce((x, v) => x + v, 0);
  if (!sum) return values.map(() => 0);
  const raw = values.map((v) => (100 * v) / sum);
  const out = raw.map(Math.floor);
  const missing = 100 - out.reduce((x, v) => x + v, 0);
  raw.map((v, i) => [v - out[i], i]).sort((x, y) => y[0] - x[0]).slice(0, missing).forEach(([, i]) => { out[i] += 1; });
  return out;
}

/** The slices of one portfolio. Money that is not invested is its own slice only when it is more than a rounding rest. */
export function slicesOf({ holdings, cash, order, colour }) {
  const rows = [...holdings].sort((x, y) => order.indexOf(x.symbol) - order.indexOf(y.symbol)).map((h) => ({ ...h, label: short(h), fill: colour[h.symbol] }));
  const invested = rows.reduce((x, h) => x + h.value, 0);
  if (cash > 0.02 * (invested + cash)) rows.push({ symbol: null, label: 'Not invested', value: cash, fill: '#334155' });
  const p = wholePercents(rows.map((h) => h.value));
  return rows.map((h, i) => ({ ...h, percent: p[i] }));
}

/** The circle: one slice per company, the amount in the middle. */
export function Circle({ slices, total, label, centre = 'total' }) {
  return (
    <div className="relative mx-auto h-36 w-full max-w-64 sm:h-56" role="img" aria-label={`${label}: ${slices.map((x) => `${x.label} ${x.percent}%`).join(', ')}`}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={slices} dataKey="value" nameKey="label" innerRadius="64%" outerRadius="96%" startAngle={90} endAngle={-270} stroke={chartColors.surface} strokeWidth={2} isAnimationActive={false}>
            {slices.map((x) => <Cell key={x.label} fill={x.fill} />)}
          </Pie>
          <Tooltip wrapperStyle={{ zIndex: 10 }} content={({ active, payload }) => (active && payload?.length ? (
            <div className="rounded-lg border border-white/10 bg-ink-950 px-3 py-2 text-xs text-slate-200 shadow-lg">{payload[0].payload.label}: {payload[0].payload.percent}%{total == null ? '' : ` · ${rupees(payload[0].payload.value)}`}</div>
          ) : null)} />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center" aria-hidden>
        <span className="text-xs font-semibold tabular-nums text-white sm:text-lg">{total == null ? '100%' : rupees(total)}</span>
        <span className="text-[10px] text-slate-400 sm:text-xs">{centre}</span>
      </div>
    </div>
  );
}

const Dot = ({ fill }) => <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ backgroundColor: fill }} aria-hidden />;

/** What a 10% fall of the biggest company would do: plain arithmetic on the amounts shown. */
const biggest = (slices) => slices.filter((x) => x.symbol).reduce((x, y) => (y.value > x.value ? y : x));

function CircleCard({ title, slices, total, isNew }) {
  const top = biggest(slices);
  return (
    <section aria-label={title} className={cn('min-w-0 rounded-2xl border p-3 sm:p-5', isNew ? 'border-brand-500/60 bg-brand-500/5' : 'border-white/10 bg-white/[0.02]')}>
      <h3 className={cn('mb-3 text-center text-sm font-semibold sm:text-base', isNew ? 'text-brand-300' : 'text-slate-100')}>{title}</h3>
      <Circle slices={slices} total={total} label={title} />
      <ul className="mt-4 space-y-2" aria-label={`${title}, company by company`}>
        {slices.map((x) => (
          <li key={x.label} className="flex items-start gap-2 text-xs sm:text-sm">
            <span className="mt-1"><Dot fill={x.fill} /></span>
            <span className="min-w-0 flex-1 break-words">{x.symbol ? <Company symbol={x.symbol} name={x.name} /> : <span className="text-slate-300">{x.label}</span>}
              <span className="block text-[11px] tabular-nums text-slate-400 sm:text-xs">{x.symbol ? `${shares(x.shares)} · ` : ''}{rupees(x.value)}</span></span>
            <span className="font-semibold tabular-nums text-white">{x.percent}%</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 border-t border-white/10 pt-3 text-xs leading-relaxed text-slate-300">Biggest slice: {top.label}, {top.percent}%. If its price falls by 10%, you lose about {rupees(top.value * 0.1)}.</p>
    </section>
  );
}

const Rest = ({ cash, total }) => (cash >= 1 && cash <= 0.02 * total ? <p className="mt-3 text-center text-[11px] text-slate-500">{rupees(cash)} stays in your account, because you can only buy whole shares.</p> : null);

/** The saved portfolio and the better one as two circles next to each other. */
export function TwoCircles({ d }) {
  const look = companyColours(d.before.holdings, d.after.holdings);
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:gap-5">
        <CircleCard title="Your portfolio now" slices={slicesOf({ holdings: d.before.holdings, cash: d.cash, ...look })} total={d.valueNow + d.cash} />
        <CircleCard isNew title="Better portfolio" slices={slicesOf({ holdings: d.after.holdings, cash: d.after.cash, ...look })} total={d.total} />
      </div>
      {d.extra > 0 && <p className="mt-3 text-center text-xs text-slate-400">The better portfolio includes the {rupees(d.extra)} you chose to add.</p>}
      <Rest cash={d.after.cash} total={d.total} />
    </div>
  );
}

/** A new portfolio: the circle, and next to it the shopping list. `look` keeps each company's colour when the style changes. */
export function CircleAndList({ holdings, cash, total, look }) {
  const [all, setAll] = useState(false);
  const slices = slicesOf({ holdings, cash, ...look });
  const shown = all || slices.length <= LIMIT + 1 ? slices : slices.slice(0, LIMIT);
  return (
    <div>
      <div className="grid items-center gap-6 lg:grid-cols-[18rem_1fr]">
        <div>
          <Circle slices={slices} total={total} label="Your portfolio" />
          {slices.length > COLOURS + 1 && <p className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-slate-400"><Dot fill={chartColors.other} /> grey: the smaller companies</p>}
        </div>
        <div>
          <table className="w-full text-xs sm:text-sm">
            <caption className="sr-only">What to buy</caption>
            <thead><tr className="text-left text-xs text-slate-400"><th className="pb-2 font-medium">Company</th><th className="pb-2 text-right font-medium">Part</th><th className="pb-2 text-right font-medium">Money</th><th className="pb-2 text-right font-medium">Buy</th></tr></thead>
            <tbody className="divide-y divide-white/5 tabular-nums">
              {shown.map((x) => (
                <tr key={x.label}>
                  <td className="py-2.5 pr-2"><span className="flex items-center gap-2"><Dot fill={x.fill} />{x.symbol ? <Company symbol={x.symbol} name={x.name} /> : x.label}</span></td>
                  <td className="py-2.5 text-right font-semibold text-white">{x.percent}%</td>
                  <td className="py-2.5 pl-2 text-right text-slate-200">{rupees(x.value)}</td>
                  <td className="py-2.5 pl-2 text-right text-slate-200">{x.symbol ? shares(x.shares) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {slices.length > LIMIT + 1 && <More open={all} n={slices.length} what="companies" onClick={() => setAll(!all)} />}
        </div>
      </div>
      <Rest cash={cash} total={total} />
    </div>
  );
}

const draftSlices = (holdings) => {
  const rows = holdings.map((h) => ({ ...h, value: h.weight }));
  return slicesOf({ holdings: rows, cash: 0, ...companyColours(rows) });
};

/** A small circle for a card: drawn with CSS, because one page shows many of them. */
export function MiniCircle({ holdings }) {
  let at = 0;
  const stops = draftSlices(holdings).flatMap((x) => {
    const from = at;
    at += x.value * 100;
    return [`${x.fill} ${from}% ${at - 0.8}%`, `${chartColors.surface} ${at - 0.8}% ${at}%`];
  });
  return (
    <span className="relative block size-16 shrink-0 rounded-full" style={{ background: `conic-gradient(${stops.join(', ')})` }} aria-hidden>
      <span className="absolute inset-3.5 rounded-full bg-ink-800" />
    </span>
  );
}

/** A ready-made portfolio before an amount is entered: which companies, and which part of the money each gets. */
export function DraftSplit({ holdings }) {
  const slices = draftSlices(holdings);
  return (
    <div className="grid items-center gap-6 lg:grid-cols-[18rem_1fr]">
      <Circle slices={slices} total={null} centre="of your money" label="This portfolio" />
      <ul className="grid gap-x-8 sm:grid-cols-2" aria-label="Companies in this portfolio">
        {slices.map((x) => (
          <li key={x.symbol} className="flex items-center gap-2 border-b border-white/5 py-2.5 text-sm">
            <Dot fill={x.fill} /><span className="min-w-0 flex-1"><Company symbol={x.symbol} name={x.name} /><span className="block text-[11px] text-slate-500">{x.sector}</span></span>
            <span className="font-semibold tabular-nums text-white">{x.percent}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Two equal choices: keep both portfolios, or replace the old one (asks first). */
export function SaveChoices({ d, settings }) {
  const navigate = useNavigate();
  const [name, setName] = useState(`${d.portfolio.name} (improved)`.slice(0, 60));
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const holdings = d.after.holdings.map(({ symbol, shares: n }) => ({ symbol, shares: n }));
  const act = async (which) => {
    setBusy(which); setError(null);
    try {
      if (which === 'new') {
        const res = await portfolioService.create({ name, source: 'optimizer', method: d.goal, cash: d.after.cash, settings, holdings });
        navigate(`/portfolios/${res.data._id}`, { state: { done: 'Saved as a new portfolio. Your old one is still in My Portfolios.' } });
      } else {
        await portfolioService.update(d.portfolio.id, { holdings, cash: d.after.cash });
        navigate(`/portfolios/${d.portfolio.id}`, { state: { done: 'Done. This portfolio now has the new shares.' } });
      }
    } catch (e) { setError(e.message); setBusy(null); }
  };
  const button = 'w-full rounded-lg px-4 py-2.5 text-sm font-semibold disabled:opacity-50';
  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-2">
        <form onSubmit={(e) => { e.preventDefault(); act('new'); }} className="flex flex-col gap-3 rounded-xl border border-white/10 p-4">
          <div><p className="text-sm font-semibold text-slate-100">Keep both</p><p className="mt-1 text-xs text-slate-400">Saves this as a new portfolio. Your old one stays as it is.</p></div>
          <label className="block"><span className="mb-1 block text-xs text-slate-400">Name of the new portfolio</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required className="w-full rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none" /></label>
          <button type="submit" disabled={Boolean(busy) || !name.trim()} className={cn(button, 'mt-auto bg-brand-500 text-ink-950 hover:bg-brand-400')}>{busy === 'new' ? 'Saving…' : 'Save as new portfolio'}</button>
        </form>
        <div className="flex flex-col gap-3 rounded-xl border border-white/10 p-4">
          <div><p className="text-sm font-semibold text-slate-100">Replace the old one</p><p className="mt-1 text-xs text-slate-400">“{d.portfolio.name}” gets the new shares. The old list is gone, and its “since saved” record starts again.</p></div>
          {!sure ? <button type="button" disabled={Boolean(busy)} onClick={() => setSure(true)} className={cn(button, 'mt-auto border border-white/15 bg-ink-700 text-slate-100 hover:bg-ink-600')}>Replace “{d.portfolio.name}”</button> : (
            <div className="mt-auto space-y-2">
              <p className="text-xs text-amber-200">Are you sure? This cannot be undone.</p>
              <div className="flex gap-2">
                <button type="button" disabled={Boolean(busy)} onClick={() => act('replace')} className={cn(button, 'bg-amber-400/90 text-ink-950 hover:bg-amber-300')}>{busy === 'replace' ? 'Replacing…' : 'Yes, replace'}</button>
                <button type="button" disabled={Boolean(busy)} onClick={() => setSure(false)} className={cn(button, 'border border-white/10 text-slate-300')}>Cancel</button>
              </div>
            </div>
          )}
        </div>
      </div>
      {error && <p role="alert" className="mt-3 text-xs text-loss">{error}</p>}
      <p className="mt-3 text-xs text-slate-500">This only saves a list in ECONEX. To really sell or buy, use your own broker app.</p>
    </div>
  );
}
