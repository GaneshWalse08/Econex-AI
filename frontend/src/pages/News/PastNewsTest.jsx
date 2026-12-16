import NewsCredit from '../../components/feedback/NewsCredit.jsx';
import { ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import Term from '../../components/help/Term.jsx';
import { Disclosure } from '../../components/ui/CollapsibleCard.jsx';
import { FORECAST_VERDICT, forecastReading, linkReading, pastReading } from '../../content/newsReadings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { newsService } from '../../services/ml.service.js';
import { formatDateIST, formatNumber } from '../../utils/format.js';

const day = (d) => formatDateIST(`${d}T12:00:00Z`);
const FAMILY = { linear: 'Simple model', random_forest: 'Random forest' };
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
/** Direction: share of right answers. The others: typical error in percentage points. */
const metric = (target, r) => {
  const v = target === 'direction' ? r?.accuracy : r?.rmse;
  return isNum(v) ? `${formatNumber(100 * v, target === 'direction' ? 1 : 3)}%` : '—';
};
const TH = ({ children, left }) => <th className={`px-2 py-1 font-medium first:pl-0 last:pr-0 ${left ? 'text-left' : 'text-right'}`}>{children}</th>;
const TD = ({ children, left }) => <td className={`px-2 py-1.5 tabular-nums text-slate-300 first:pl-0 last:pr-0 ${left ? 'text-left' : 'text-right'}`}>{children}</td>;

function BySector({ rows }) {
  const names = [...new Set(rows.map((r) => r.sector))].sort();
  const rate = (sector, when) => { const r = rows.find((x) => x.sector === sector && x.when === when); return r ? `${Math.round((100 * r.same) / r.cases)}% of ${r.cases}` : '—'; };
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[320px] text-xs">
        <caption className="pb-1 text-left text-slate-400">How often mood and price pointed the same way (sectors with at least 30 cases)</caption>
        <thead><tr className="text-[11px] text-slate-500"><TH left>Sector</TH><TH>Same day</TH><TH>Next day</TH></tr></thead>
        <tbody className="divide-y divide-white/5">
          {names.map((s) => <tr key={s}><TD left>{s}</TD><TD>{rate(s, 'sameDay')}</TD><TD>{rate(s, 'nextDay')}</TD></tr>)}
        </tbody>
      </table>
      <p className="mt-1 text-[11px] text-slate-500">With this many sectors, one or two will look good or bad by luck alone.</p>
    </div>
  );
}

function Forecast({ d }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[620px] text-xs">
        <caption className="pb-1 text-left text-slate-400">
          Tested on {day(d.testPeriod.from)} to {day(d.testPeriod.to)} ({d.testPeriod.days} trading days). Up or down: share of right answers, higher is better. The others: typical error, lower is better.
        </caption>
        <thead><tr className="text-[11px] text-slate-500"><TH left>What was predicted</TH><TH left>Model</TH><TH>Simple guess</TH><TH>Prices only</TH><TH>Prices + news</TH><TH>Did news help?</TH></tr></thead>
        <tbody className="divide-y divide-white/5">
          {d.targets.flatMap((t) => t.families.map((f) => (
            <tr key={`${t.target}-${f.family}`}>
              <TD left>{t.label}</TD><TD left>{FAMILY[f.family] ?? f.family}</TD>
              <TD>{metric(t.target, f.price_news?.naive)}</TD><TD>{metric(t.target, f.price?.all)}</TD><TD>{metric(t.target, f.price_news?.all)}</TD>
              <TD>{FORECAST_VERDICT[f.verdict?.all] ?? '—'}</TD>
            </tr>
          )))}
        </tbody>
      </table>
    </div>
  );
}

function Method({ d }) {
  const c = d.dataCheck;
  return (
    <div className="space-y-3 text-xs leading-relaxed text-slate-300">
      {c && <p><span className="font-semibold text-slate-200">Data:</span> {c.daysWithoutNews ? `${c.daysWithoutNews} of ${c.days} days had no news` : `news on all ${c.days} days`}, usually about {formatNumber(c.perDayMedian, 0)} headlines a day, from {formatNumber(c.sites, 0)} websites, about {c.companies} companies.</p>}
      <ul className="list-disc space-y-1 pl-4">
        <li>News after 3:30 pm counts for the next trading day. Only what was known at the close was used to predict the next day.</li>
        <li>The models learned from earlier months only. The month before each test month was used to choose the settings, and the test month was predicted once.</li>
        <li>“Simple guess” uses no news and no model: it assumes the share moves with the NIFTY 50, or repeats the usual result of the earlier months.</li>
        <li>“Better” or “worse” is said only when luck is an unlikely explanation, after allowing for the number of tests made.</li>
      </ul>
      <p className="font-semibold text-slate-200">Limits</p>
      <ul className="list-disc space-y-1 pl-4">
        <li>Only a few months of news. Another period could give a different answer.</li>
        <li>Only headlines were read, by a model that makes mistakes, and only those that name a company ECONEX follows.</li>
        <li>The time is when the news archive first saw the article, which can be later than when it was published.</li>
        <li>Trading costs are not included, so this says nothing about profit.</li>
      </ul>
    </div>
  );
}

/** Module 7: the test on past headlines. Loaded only when the section is opened. Link (same time) and forecast (next day) are kept apart. */
export default function PastNewsTest() {
  const res = useAsync(() => newsService.impact(), []);
  const d = res.data?.data;
  if (res.loading) return <LoadingState label="Loading the past test…" />;
  if (res.error) return <ErrorState message={res.error.message} onRetry={res.reload} />;
  if (!d?.sectorRecord) return <p className="text-xs text-slate-400">The test on past news has not been run yet.</p>;
  const { sameDay, nextDay, correlation, bySector = [] } = d.sectorRecord;
  return (
    <div className="space-y-4 text-xs leading-relaxed text-slate-300">
      <p className="text-slate-400">Past test: {day(d.window.from)} to {day(d.window.to)}, {formatNumber(d.window.articles, 0)} headlines.</p>
      <div>
        <h3 className="font-semibold text-slate-200">1. Do news and prices move together?</h3>
        <p className="mt-1"><Term k="sameDay">Same day</Term>: {pastReading(sameDay)} {correlation && linkReading(correlation.sameDay)}</p>
        <p className="mt-1 text-slate-400">Moving together is not prediction: many headlines describe a move that has already happened.</p>
      </div>
      <div>
        <h3 className="font-semibold text-slate-200">2. Could the news have predicted the next day?</h3>
        <p className="mt-1"><Term k="nextDay">Next day</Term>: {pastReading(nextDay)} {correlation && linkReading(correlation.nextDay)}</p>
        <p className="mt-1">{forecastReading(d.targets)}</p>
      </div>
      <div className="space-y-3">
        {bySector.length > 0 && <Disclosure title="Same-way cases by sector"><BySector rows={bySector} /></Disclosure>}
        {d.testPeriod && <Disclosure title="The forecast test in numbers"><Forecast d={d} /></Disclosure>}
        <Disclosure title="How this was tested, and its limits"><Method d={d} /></Disclosure>
      </div>
      {d.source && <NewsCredit sources={[d.source]} />}
    </div>
  );
}
