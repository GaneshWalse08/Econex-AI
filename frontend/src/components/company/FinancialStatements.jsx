import DataFooter from '../feedback/DataFooter.jsx';
import { Card, CardHeader } from '../ui/Card.jsx';
import {
  BALANCE_SHEET, CASH_FLOW, DIVIDEND_ROW, EFFICIENCY, PL_FINANCIAL, PL_STANDARD, RETURN_ROWS,
} from '../../content/statementRows.js';
import { formatRatioPct } from '../../utils/format.js';
import InfoTip from './InfoTip.jsx';
import QuarterBars from './QuarterBars.jsx';
import StatementTable from './StatementTable.jsx';
import { monthYear, moneyUnit } from './format.js';

const SOURCE = 'ECONEX, from statements published on Yahoo Finance (consolidated)';

function Section({ id, title, subtitle, explain, children, footer }) {
  return (
    <Card id={id} className="scroll-mt-24">
      <CardHeader title={title} subtitle={subtitle} explain={explain} />
      {children}
      {footer}
    </Card>
  );
}

function GrowthBox({ title, rows, tip }) {
  const shown = rows.filter(([, v]) => v != null);
  if (!shown.length) return null;
  return (
    <div className="rounded-lg border border-white/5 bg-ink-900/60 px-4 py-3">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-200">{title}<InfoTip title={title}>{tip}</InfoTip></p>
      <dl className="space-y-1 text-xs">
        {shown.map(([label, v]) => (
          <div key={label} className="flex justify-between"><dt className="text-slate-400">{label}</dt><dd className="tabular-nums text-slate-100">{formatRatioPct(v, 0)}</dd></div>
        ))}
      </dl>
    </div>
  );
}

/** Stock-price CAGR from the chart's past-return figures (dividends included). */
const priceCagr = (perf, key, years) => {
  const r = perf?.[key]?.returnPct;
  return r == null || r <= -100 ? null : (1 + r / 100) ** (1 / years) - 1;
};

export default function FinancialStatements({ fin, meta, performance }) {
  const unit = moneyUnit(fin.currency);
  const years = [...fin.years].sort((a, b) => new Date(a.periodEnd) - new Date(b.periodEnd));
  const latest = fin.years.find((y) => y.isLatest) ?? fin.years[0];
  const financial = latest.tables?.pl?.layout === 'financial';
  const plRows = [...(financial ? PL_FINANCIAL : PL_STANDARD), DIVIDEND_ROW];
  const quarters = [...(fin.quarters ?? [])].sort((a, b) => new Date(a.periodEnd) - new Date(b.periodEnd));
  const yearCols = years.map((y) => ({ key: y.periodEnd, label: monthYear(y.periodEnd), y }));
  const ttm = latest.ttm;
  const plCols = ttm ? [...yearCols, { key: 'ttm', label: 'TTM', note: `to ${monthYear(ttm.to)}`, ttm }] : yearCols;
  const unitNote = `Figures in ${unit.label}${fin.currency && fin.currency !== 'INR' ? ' (the company reports in this currency)' : ''}. Hover the ⓘ next to a row to see how it is calculated.`;
  const footer = <DataFooter meta={meta} note="Yahoo publishes about the last 4 years and 5 quarters; older periods are not shown rather than estimated." />;

  const recent = fin.years.slice(0, 3).map((y) => y.ratios?.roe).filter((v) => v != null);
  const roeAvg = recent.length >= 2 ? recent.reduce((a, b) => a + b, 0) / recent.length : null;
  const prev = fin.years[1];
  const growth1 = (a, b) => (a == null || b == null || b <= 0 ? null : a / b - 1);
  const salesKey = financial ? 'netRevenue' : 'sales';

  return (
    <>
      <Section id="quarters" title="Quarterly results" subtitle={`Consolidated · ${unitNote}`} explain="quarterlyResults" footer={footer}>
        {quarters.length > 0 && <QuarterBars quarters={quarters} financial={financial} unit={unit} />}
        {quarters.length ? (
          <StatementTable currency={fin.currency} caption="Quarterly results" unit={unit} highlightLast
            columns={quarters.map((q) => ({ key: q.periodEnd, label: monthYear(q.periodEnd), q }))}
            rows={(financial ? PL_FINANCIAL : PL_STANDARD)}
            value={(c, r) => c.q.pl?.[r.key]} />
        ) : <p className="text-sm text-slate-500">No quarterly results stored for this company yet.</p>}
        {quarters.length > 1 && <QuarterGapNote quarters={quarters} />}
        {quarters.length > 0 && new Date(quarters.at(-1).periodEnd) < new Date(latest.periodEnd) && (
          <p role="note" className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
            Out of date: the newest quarter we have ({monthYear(quarters.at(-1).periodEnd)}) is older than the latest yearly results ({monthYear(latest.periodEnd)}). The data provider has not published recent quarters for this company.
          </p>
        )}
      </Section>

      <Section id="pnl" title="Profit & loss" subtitle={`Consolidated · ${unitNote}`} explain="profitLoss" footer={footer}>
        <StatementTable currency={fin.currency} caption="Profit and loss" unit={unit} highlightLast columns={plCols} rows={plRows}
          value={(c, r) => (c.ttm ? c.ttm[r.key] : c.y.tables?.pl?.[r.key])} />
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <GrowthBox title="Sales growth" tip="Compounded yearly growth of sales (net revenue for lenders) over the period."
            rows={[['3 years', latest.ratios?.revenueCagr3y], ['Last year', growth1(latest.tables?.pl?.[salesKey], prev?.tables?.pl?.[salesKey])]]} />
          <GrowthBox title="Profit growth" tip="Compounded yearly growth of net profit over the period. Not shown when the starting profit was zero or a loss."
            rows={[['3 years', latest.ratios?.netIncomeCagr3y], ['Last year', growth1(latest.tables?.pl?.netProfit, prev?.tables?.pl?.netProfit)]]} />
          <GrowthBox title="Stock price CAGR" tip="Yearly growth of the share price including dividends, from the price history."
            rows={[['5 years', priceCagr(performance, '5Y', 5)], ['3 years', priceCagr(performance, '3Y', 3)], ['1 year', priceCagr(performance, '1Y', 1)]]} />
          <GrowthBox title="Return on equity" tip="Net profit ÷ average shareholders’ equity."
            rows={[['3-year average', roeAvg], ['Last year', latest.ratios?.roe]]} />
        </div>
      </Section>

      <Section id="balance-sheet" title="Balance sheet" subtitle={`Consolidated · ${unitNote}`} explain="balanceSheet" footer={footer}>
        <StatementTable currency={fin.currency} caption="Balance sheet" unit={unit} highlightLast columns={yearCols} rows={BALANCE_SHEET}
          value={(c, r) => c.y.tables?.bs?.[r.key]} />
      </Section>

      <Section id="cash-flow" title="Cash flows" subtitle={`Consolidated · ${unitNote}`} explain="cashFlows" footer={footer}>
        <StatementTable currency={fin.currency} caption="Cash flows" unit={unit} highlightLast columns={yearCols}
          rows={financial ? CASH_FLOW.filter((r) => r.key !== 'cfoToEbitda') : CASH_FLOW}
          value={(c, r) => c.y.tables?.cf?.[r.key]} />
        {financial && <p className="mt-3 text-xs text-slate-500">For banks and lenders, lending and deposits flow through operating cash, so these lines swing widely and say little about health.</p>}
      </Section>

      <Section id="ratios" title="Ratios" subtitle="Efficiency and returns, year by year" explain="ratiosTable" footer={footer}>
        {financial ? (
          <>
            <StatementTable currency={fin.currency} caption="Ratios" unit={unit} highlightLast columns={yearCols} rows={RETURN_ROWS.filter((r) => r.key === 'roe')}
              value={(c, r) => c.y.ratios?.[r.key]} />
            <p className="mt-3 text-xs text-slate-500">Debtor, inventory and payable days and ROCE are not meaningful for banks, lenders and insurers: money itself is their stock.</p>
          </>
        ) : (
          <StatementTable currency={fin.currency} caption="Ratios" unit={unit} highlightLast columns={yearCols} rows={[...EFFICIENCY, ...RETURN_ROWS]}
            value={(c, r) => (r.key === 'roce' || r.key === 'roe' ? c.y.ratios?.[r.key] : c.y.tables?.efficiency?.[r.key])} />
        )}
      </Section>
    </>
  );
}

function QuarterGapNote({ quarters }) {
  const gaps = [];
  for (let i = 1; i < quarters.length; i += 1) {
    const a = new Date(quarters[i - 1].periodEnd);
    const b = new Date(quarters[i].periodEnd);
    const months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
    if (months > 3) gaps.push(`${monthYear(quarters[i - 1].periodEnd)} → ${monthYear(quarters[i].periodEnd)}`);
  }
  if (!gaps.length) return null;
  return <p className="mt-3 text-xs text-amber-200/80">Missing quarter(s) between {gaps.join(', ')}: the data provider did not publish them. They are left out, not estimated.</p>;
}

