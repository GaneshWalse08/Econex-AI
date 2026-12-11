import { Activity, Gauge } from 'lucide-react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import BreadthBar from '../../components/market/BreadthBar.jsx';
import IndexCard from '../../components/market/IndexCard.jsx';
import MarketStates from '../../components/market/MarketStates.jsx';
import MoversTable from '../../components/market/MoversTable.jsx';
import SectorBars from '../../components/market/SectorBars.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { useLiveResource } from '../../hooks/useLiveResource.js';
import { selectAuth } from '../../redux/slices/authSlice.js';
import { marketService } from '../../services/market.service.js';
import { formatNumber, formatPct } from '../../utils/format.js';

const HEADLINE = ['^NSEI', '^BSESN', '^CRSLDX', '^NSEBANK', '^CNXIT'];

export default function DashboardPage() {
  const { user } = useSelector(selectAuth);
  const { data, error, loading, reload } = useLiveResource(() => marketService.overview(), []);
  const ov = data?.data;
  const meta = data?.meta;
  const headline = ov ? HEADLINE.map((s) => ov.indices.find((i) => i.symbol === s)).filter(Boolean) : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Hello, {user?.name?.split(' ')[0]}</h1>
        <p className="mt-1 text-sm text-slate-400">Market intelligence across the ECONEX universe of NSE companies.</p>
      </div>

      <MarketStates loading={loading} error={error} reload={reload}>
        {ov && (
          <>
            <section aria-label="Key indices" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
              {headline.map((i) => <IndexCard key={i.symbol} index={i} />)}
            </section>

            <div className="grid gap-6 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader title="Top gainers" subtitle="Largest % rise vs previous close" action={<Link to="/market/movers" className="text-xs text-brand-400 hover:text-brand-300">View top 10</Link>} />
                <MoversTable rows={ov.gainers} compact caption="Top gainers" />
                <div className="mt-6 border-t border-white/5 pt-5">
                  <CardHeader title="Top losers" subtitle="Largest % fall vs previous close" />
                </div>
                <MoversTable rows={ov.losers} compact caption="Top losers" />
                <DataFooter meta={meta} />
              </Card>
              <div className="space-y-6">
                <Card>
                  <CardHeader title="Market breadth" subtitle="Universe advances vs declines" action={<Activity className="size-4 text-slate-500" />} />
                  <BreadthBar breadth={ov.breadth} />
                </Card>
                <Card>
                  <CardHeader title="Volatility" action={<Gauge className="size-4 text-slate-500" />} />
                  <dl className="space-y-2 text-sm">
                    <div className="flex justify-between"><dt className="text-slate-400">India VIX</dt><dd className="tabular-nums text-slate-100">{formatNumber(ov.volatility?.indiaVix)} <span className="text-xs text-slate-500">({formatPct(ov.volatility?.indiaVixChangePct)})</span></dd></div>
                    <div className="flex justify-between"><dt className="text-slate-400">NIFTY 50 realised vol (20d, ann.)</dt><dd className="tabular-nums text-slate-100">{ov.volatility?.nifty20dRealizedVolPct != null ? `${formatNumber(ov.volatility.nifty20dRealizedVolPct)}%` : '—'}</dd></div>
                  </dl>
                  <p className="mt-3 text-xs text-slate-500">Market sentiment (news NLP) arrives in Phase 4.</p>
                </Card>
              </div>
            </div>

            <Card>
              <CardHeader title="Sector performance" subtitle="Equal-weighted average % change of universe stocks per sector (hover for the official sector index)" />
              <SectorBars sectors={ov.sectors} />
              <DataFooter meta={meta} />
            </Card>
          </>
        )}
      </MarketStates>
    </div>
  );
}
