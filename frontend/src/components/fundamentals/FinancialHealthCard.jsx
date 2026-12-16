import { financialQualityReading, componentWord } from '../../content/readings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { stockService } from '../../services/stock.service.js';
import { formatDateIST, formatNumber, formatRatioPct } from '../../utils/format.js';
import ScoreMeter from '../esg/ScoreMeter.jsx';
import DataFooter from '../feedback/DataFooter.jsx';
import { ErrorState, LoadingState } from '../feedback/States.jsx';
import Term from '../help/Term.jsx';
import { Card, CardHeader } from '../ui/Card.jsx';
import { Disclosure } from '../ui/CollapsibleCard.jsx';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// [ratio key, label, format]: the inputs of the score, as stored with it (financialQuality.inputs)
const INPUT_LABELS = {
  roe: ['ROE', 'pct'], roce: ['ROCE', 'pct'], operatingMargin: ['Operating margin', 'pct'],
  debtToEquity: ['Debt / equity', 'x'], currentRatio: ['Current ratio', 'x'], interestCover: ['Interest cover', 'x'],
  revenueCagr3y: ['Sales growth, 3-yr', 'pct'], netIncomeCagr3y: ['Profit growth, 3-yr', 'pct'],
  pe: ['P/E', 'x'], pb: ['P/B', 'x'],
};
const fmtInput = (v, kind) => (kind === 'pct' ? formatRatioPct(v) : isNum(v) ? `${formatNumber(v, kind === 'x' ? 2 : 1)}` : '—');
const peerLabel = (g) => (g === 'universe' ? 'All companies' : g?.startsWith('sector:') ? g.slice(7) : g);

/** The score, opened up: every input, what it was compared with, and how the parts combine. */
function ScoreBreakdown({ fq }) {
  if (!fq?.inputs) return <p className="text-sm text-slate-500">The detailed breakdown appears after the next fundamentals run.</p>;
  const w = fq.weights ?? {};
  return (
    <div>
      <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-xs text-slate-400">
        <li>Each number below is compared with similar companies. “vs peers” is how many standard steps (<Term k="zScore">z-score</Term>) it sits above (+) or below (−) their average; for debt, P/E and P/B lower counts as better, so the sign is flipped.</li>
        <li>The steps are averaged within each part (Profit, Safety from debt, Growth, Price).</li>
        <li>The parts are combined with fixed weights: {PARTS.map(([k, label]) => `${label} ${Math.round((w[k] ?? 0) * 100)}%`).join(', ')}. A part with no data is left out and the others are re-weighted.</li>
        <li>The result is turned into 0–100 with the bell curve, so 50 = exactly average for the peer group.</li>
      </ol>
      <div className="-mx-5 mt-3 overflow-x-auto lg:mx-0">
        <table className="w-full min-w-[560px] text-sm">
          <caption className="sr-only">Inputs of the financial health score</caption>
          <thead>
            <tr className="border-b border-white/10 text-left text-[11px] uppercase tracking-wide text-slate-500">
              <th scope="col" className="py-2 pl-5 pr-3 font-medium lg:pl-0">Part · number</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">This company</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Peer median</th>
              <th scope="col" className="px-3 py-2 text-left font-medium">Compared with</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">vs peers</th>
            </tr>
          </thead>
          <tbody>
            {PARTS.map(([part, label, , keys]) => {
              const used = keys.filter((k) => fq.inputs[k]);
              return [
                <tr key={part} className="border-b border-white/5 bg-white/[0.02]">
                  <th scope="rowgroup" colSpan={4} className="py-1.5 pl-5 pr-3 text-left text-xs font-semibold text-slate-200 lg:pl-0">{label} · weight {Math.round((w[part] ?? 0) * 100)}%</th>
                  <td className="px-3 py-1.5 text-right text-xs tabular-nums text-slate-200">{isNum(fq.components?.[part]) ? formatNumber(fq.components[part], 2) : 'not used'}</td>
                </tr>,
                ...used.map((k) => {
                  const i = fq.inputs[k];
                  const [name, kind] = INPUT_LABELS[k] ?? [k, 'x'];
                  return (
                    <tr key={k} className="border-b border-white/5">
                      <th scope="row" className="py-1.5 pl-8 pr-3 text-left font-normal text-slate-300 lg:pl-3">{name}</th>
                      <td className="px-3 py-1.5 text-right tabular-nums text-slate-100">{fmtInput(i.value, kind)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-slate-400">{fmtInput(i.peerMedian, kind)}</td>
                      <td className="px-3 py-1.5 text-xs text-slate-400">{peerLabel(i.peerGroup)} ({i.peerCount})</td>
                      <td className={`px-3 py-1.5 text-right tabular-nums ${i.z >= 0 ? 'text-gain' : 'text-loss'}`}>{i.z >= 0 ? '+' : '−'}{formatNumber(Math.abs(i.z), 2)}</td>
                    </tr>
                  );
                }),
              ];
            })}
          </tbody>
        </table>
      </div>
      {isNum(fq.combinedZ) && (
        <p className="mt-2 text-xs text-slate-300">
          Weighted result {fq.combinedZ >= 0 ? '+' : '−'}{formatNumber(Math.abs(fq.combinedZ), 2)} steps → bell curve → <span className="font-semibold text-white">{Math.round(fq.score)} / 100</span>.
        </p>
      )}
    </div>
  );
}

// [component, label, what it uses, ratio keys]
const PARTS = [
  ['profitability', 'Profit', 'ROE, ROCE, operating margin', ['roe', 'roce', 'operatingMargin']],
  ['stability', 'Safety from debt', 'Debt/equity, current ratio, interest cover', ['debtToEquity', 'currentRatio', 'interestCover']],
  ['growth', 'Growth', '3-year sales and profit growth', ['revenueCagr3y', 'netIncomeCagr3y']],
  ['valuation', 'Price for what it earns', 'P/E and P/B (lower = cheaper)', ['pe', 'pb']],
];

function peerText(fq) {
  const groups = Object.values(fq?.peerGroups ?? {});
  if (!groups.length) return null;
  const sector = groups.find((g) => g.startsWith('sector:'));
  const anyUniverse = groups.some((g) => g === 'universe');
  if (sector && !anyUniverse) return `Compared with other ${sector.slice(7)} companies.`;
  if (sector) return `Compared with other ${sector.slice(7)} companies, and with all ${fq.universeSize} companies where fewer than 5 peers had that number.`;
  return `Compared with all ${fq.universeSize} companies (fewer than 5 companies of this type had these numbers).`;
}

export default function FinancialHealthCard({ symbol }) {
  const res = useAsync(() => stockService.financials(symbol), [symbol]);
  if (res.loading) return <Card><LoadingState label="Loading financial health…" /></Card>;
  if (res.error?.status === 404) {
    return (
      <Card>
        <CardHeader title="Financial health" explain="financialHealth" />
        <p className="text-sm text-slate-500">No yearly results stored for this company yet. They are loaded by the weekly fundamentals job.</p>
      </Card>
    );
  }
  if (res.error) return <Card><ErrorState message={res.error.message} onRetry={res.reload} /></Card>;

  const { currency, financialQuality: fq, years } = res.data.data;
  const latest = years[0];
  const notMeaningful = new Set(latest.notMeaningful ?? []);
  const flags = latest.flags ?? [];

  return (
    <Card>
      <CardHeader title="Financial health (ECONEX’s own calculations)"
        subtitle="From the company’s yearly results, compared with similar companies"
        explain="financialHealth" reading={financialQualityReading(fq)} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div>
          <p className="text-xs text-slate-400"><Term k="financialQuality">Financial health score</Term> · {latest.fiscalYear}</p>
          <p className="mt-1 text-4xl font-semibold tabular-nums text-white">{isNum(fq?.score) ? Math.round(fq.score) : '—'}<span className="text-base text-slate-500"> / 100</span></p>
          <div className="mt-2"><ScoreMeter value={fq?.score} label="Financial health" size="lg" /></div>
          <dl className="mt-4 space-y-2">
            {PARTS.map(([k, label, what, keys]) => {
              const v = fq?.components?.[k];
              const notUsed = keys.every((r) => notMeaningful.has(r));
              return (
                <div key={k} className="flex items-start justify-between gap-3 text-sm">
                  <dt className="text-slate-300">{label}<span className="block text-[11px] text-slate-500">{what}</span></dt>
                  <dd className="text-right text-xs text-slate-200">
                    {isNum(v) ? componentWord(v) : notUsed ? 'not used for financial firms' : 'not enough data'}
                    {isNum(v) && <span className="block tabular-nums text-[11px] text-slate-500"><Term k="zScore" align="right">{formatNumber(v, 2)} vs peers</Term></span>}
                  </dd>
                </div>
              );
            })}
          </dl>
          {fq && <p className="mt-3 text-[11px] text-slate-500">{peerText(fq)} Valuation uses today’s market value ÷ the latest year’s profit.</p>}
          {isNum(latest.ratios?.pe) && (
            <p className="mt-2 text-xs text-slate-400"><Term k="pe">P/E</Term> {formatNumber(latest.ratios.pe, 1)} · <Term k="pb">P/B</Term> {formatNumber(latest.ratios.pb, 1)}</p>
          )}
        </div>

        <div className="lg:col-span-2">
          <Disclosure title="How this score is calculated" className="rounded-xl border border-white/5 bg-ink-900/40 p-4"><ScoreBreakdown fq={fq} /></Disclosure>
          {currency !== 'INR' && (
            <p role="note" className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
              This company reports its results in {currency}, so P/E and P/B cannot be computed and the valuation part is left out. Percentages are not affected.
            </p>
          )}
          {flags.filter((f) => !f.startsWith('Statements are reported in')).map((f) => (
            <p key={f} role="note" className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">{f}</p>
          ))}
          <p className="mt-3 text-[11px] text-slate-500">
            Year ending {formatDateIST(latest.periodEnd)} · <Term k="consolidated">consolidated</Term> figures · year-by-year numbers are in the Profit &amp; Loss, Balance Sheet and Ratios sections above
          </p>
        </div>
      </div>
      <DataFooter meta={res.data.meta} asOfLabel="Calculated" />
    </Card>
  );
}
