import { financialQualityReading, componentWord } from '../../content/readings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { stockService } from '../../services/stock.service.js';
import { formatDateIST, formatNumber, formatRatioPct, formatRupeeCompact } from '../../utils/format.js';
import ScoreMeter from '../esg/ScoreMeter.jsx';
import DataFooter from '../feedback/DataFooter.jsx';
import { ErrorState, LoadingState } from '../feedback/States.jsx';
import Term from '../help/Term.jsx';
import { Card, CardHeader } from '../ui/Card.jsx';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const times = (v) => (isNum(v) ? `${formatNumber(v, 1)}×` : '—');

const money = (v, currency) => {
  if (!isNum(v)) return '—';
  if (currency === 'INR') return formatRupeeCompact(v);
  const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(Math.abs(v));
  return `${v < 0 ? '−' : ''}${currency} ${compact}`;
};

// [ratio key, label, glossary term, plain meaning, formatter]
const ROWS = [
  ['roe', 'ROE', 'roe', 'Profit on the owners’ money', (v) => formatRatioPct(v)],
  ['roce', 'ROCE', 'roce', 'Profit on all money used in the business', (v) => formatRatioPct(v)],
  ['operatingMargin', 'Operating margin', 'operatingMargin', 'Business profit per ₹100 of sales', (v) => formatRatioPct(v)],
  ['netMargin', 'Net margin', 'netMargin', 'Final profit per ₹100 of sales', (v) => formatRatioPct(v)],
  ['debtToEquity', 'Debt / equity', 'debtToEquity', 'Loans for every ₹1 of owners’ money', (v) => formatNumber(v)],
  ['currentRatio', 'Current ratio', 'currentRatio', 'Above 1 = can pay near-term bills', (v) => formatNumber(v)],
  ['interestCover', 'Interest cover', 'interestCover', 'How many times profit covers interest', times],
  ['revenueGrowth', 'Sales growth', 'revenueGrowth', 'Compared with the year before', (v) => formatRatioPct(v)],
  ['revenueCagr3y', 'Sales growth, 3-yr avg', 'cagr', 'Average yearly growth over 3 years', (v) => formatRatioPct(v)],
  ['netIncomeCagr3y', 'Profit growth, 3-yr avg', 'cagr', 'Average yearly growth over 3 years', (v) => formatRatioPct(v)],
  ['dividendPayout', 'Dividend payout', 'dividendPayout', 'Share of profit paid out as cash', (v) => formatRatioPct(v, 0)],
];
const MONEY_ROWS = [
  ['revenue', 'Revenue', 'revenue', 'Total sales in the year'],
  ['netIncome', 'Net profit', 'netIncome', 'Profit after all costs and tax'],
];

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
  const cols = years.slice(0, 4);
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
          <div className="-mx-5 overflow-x-auto lg:mx-0 lg:overflow-visible">
            <table className="w-full min-w-[520px] text-sm">
              <caption className="sr-only">Ratios by fiscal year, newest first</caption>
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                  <th scope="col" className="py-2 pl-5 pr-3 font-medium lg:pl-0">Number</th>
                  {cols.map((y) => (
                    <th key={y.fiscalYear} scope="col" className="px-3 py-2 text-right font-medium">
                      <Term k="fiscalYear" align="right">{y.fiscalYear}</Term>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {ROWS.map(([key, label, term, plain, fmt]) => (
                  <tr key={key}>
                    <th scope="row" className="py-2 pl-5 pr-3 text-left font-normal text-slate-300 lg:pl-0">
                      <Term k={term}>{label}</Term>
                      <span className="block text-[11px] text-slate-500">{plain}</span>
                    </th>
                    {notMeaningful.has(key) ? (
                      <td colSpan={cols.length} className="px-3 py-2 text-right text-[11px] text-slate-500">Not meaningful for banks, lenders and insurers</td>
                    ) : cols.map((y) => (
                      <td key={y.fiscalYear} className="px-3 py-2 text-right tabular-nums text-slate-100">{fmt(y.ratios?.[key])}</td>
                    ))}
                  </tr>
                ))}
                {MONEY_ROWS.map(([key, label, term, plain]) => (
                  <tr key={key}>
                    <th scope="row" className="py-2 pl-5 pr-3 text-left font-normal text-slate-300 lg:pl-0">
                      <Term k={term}>{label}</Term><span className="block text-[11px] text-slate-500">{plain}</span>
                    </th>
                    {cols.map((y) => <td key={y.fiscalYear} className="px-3 py-2 text-right tabular-nums text-slate-100">{money(y.raw?.[key], currency)}</td>)}
                  </tr>
                ))}
                <tr>
                  <th scope="row" className="py-2 pl-5 pr-3 text-left font-normal text-slate-300 lg:pl-0">
                    <Term k="freeCashFlow">Free cash flow</Term><span className="block text-[11px] text-slate-500">Cash left after costs and investment</span>
                  </th>
                  {cols.map((y) => <td key={y.fiscalYear} className="px-3 py-2 text-right tabular-nums text-slate-100">{money(y.ratios?.freeCashFlow, currency)}</td>)}
                </tr>
              </tbody>
            </table>
          </div>
          {currency !== 'INR' && (
            <p role="note" className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
              This company reports its results in {currency}, so money amounts are in {currency}. Percentages are not affected.
            </p>
          )}
          {flags.filter((f) => !f.startsWith('Statements are reported in')).map((f) => (
            <p key={f} role="note" className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">{f}</p>
          ))}
          <p className="mt-3 text-[11px] text-slate-500">
            Year ending {formatDateIST(latest.periodEnd)} · <Term k="consolidated">consolidated</Term> figures · “—” = not in the published statements
          </p>
        </div>
      </div>
      <DataFooter meta={res.data.meta} asOfLabel="Calculated" />
    </Card>
  );
}
