import DataFooter from '../feedback/DataFooter.jsx';
import { Card, CardHeader } from '../ui/Card.jsx';
import { formatDateIST, formatNumber, formatRatioPct } from '../../utils/format.js';
import InfoTip from './InfoTip.jsx';

/**
 * Who owns the company. Only the provider's snapshot is available today (insiders vs institutions);
 * the quarterly promoter / FII / DII / public split is published in the exchange shareholding-pattern
 * filings, which ECONEX does not have yet. The card says so instead of inventing the split.
 */
export default function Shareholding({ holders, asOf }) {
  const rows = holders ? [
    ['Insiders (≈ promoters)', holders.insidersPct, 'Shares held by the founders, promoter group, directors and other insiders, as classified by the data provider. Close to, but not the same as, the “promoter” holding in Indian filings.'],
    ['Institutions', holders.institutionsPct, 'Shares held by mutual funds, insurers, pension funds, banks and foreign institutions together.'],
    ['Public & others', holders.insidersPct != null && holders.institutionsPct != null ? Math.max(0, 1 - holders.insidersPct - holders.institutionsPct) : null, '100% − Insiders − Institutions: individual investors and everyone else.'],
  ] : [];
  return (
    <Card id="shareholding" className="scroll-mt-24">
      <CardHeader title="Shareholding pattern" subtitle="Who owns the company’s shares" explain="shareholding" />
      {holders ? (
        <>
          <ul className="space-y-3">
            {rows.map(([label, v, tip]) => (
              <li key={label}>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="inline-flex items-center gap-1.5 text-slate-300">{label}<InfoTip title={label}>{tip}</InfoTip></span>
                  <span className="tabular-nums text-slate-100">{formatRatioPct(v, 2)}</span>
                </div>
                <div className="h-2 rounded-full bg-ink-900" aria-hidden>
                  <div className="h-2 rounded-full bg-brand-500/80" style={{ width: `${Math.min(100, (v ?? 0) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
          {holders.institutionsCount != null && <p className="mt-3 text-xs text-slate-400">Held by about {formatNumber(holders.institutionsCount, 0)} institutions.</p>}
        </>
      ) : <p className="text-sm text-slate-500">No shareholding snapshot stored for this company yet.</p>}
      <p className="mt-4 rounded-lg border border-white/10 bg-ink-900/60 px-3 py-2 text-xs text-slate-400">
        The quarter-by-quarter split into promoters, foreign institutions (FIIs), domestic institutions (DIIs), government and public
        comes from the shareholding-pattern filings on the stock exchange. ECONEX does not have those filings yet, so that table is not shown rather than guessed.
      </p>
      <DataFooter source="Yahoo Finance major-holders snapshot" asOf={asOf} asOfLabel="Fetched" freshness="EOD" note={asOf ? `Snapshot as of ${formatDateIST(asOf)}; not a history.` : undefined} />
    </Card>
  );
}
