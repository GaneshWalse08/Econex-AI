import { Activity, Gauge } from 'lucide-react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import Explain from '../../components/help/Explain.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import BreadthBar from '../../components/market/BreadthBar.jsx';
import IndexCard from '../../components/market/IndexCard.jsx';
import MarketStates from '../../components/market/MarketStates.jsx';
import MoversTable from '../../components/market/MoversTable.jsx';
import SectorBars from '../../components/market/SectorBars.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { useLiveResource } from '../../hooks/useLiveResource.js';
import { selectAuth } from '../../redux/slices/authSlice.js';
import { marketService } from '../../services/market.service.js';
import { breadthReading, indicesReading, moversReading, sectorReading, vixReading } from '../../content/readings.js';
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
      <PageIntro page="dashboard" title={`Hello, ${user?.name?.split(' ')[0] ?? 'there'}`} />

      <MarketStates loading={loading} error={error} reload={reload}>
        {ov && (
          <>
            <section aria-label="Key indices">
              <Explain id="keyIndices" reading={indicesReading(ov.indices)} />
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
                {headline.map((i) => <IndexCard key={i.symbol} index={i} />)}
              </div>
            </section>

            <div className="grid gap-6 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader title="Top gainers" subtitle="Shares that went up the most since the previous day" explain="gainers" reading={moversReading(ov.gainers, 'gainers')} action={<Link to="/market/movers" className="text-xs text-brand-400 hover:text-brand-300">View top 10</Link>} />
                <MoversTable rows={ov.gainers} compact caption="Top gainers" />
                <div className="mt-6 border-t border-white/5 pt-5">
                  <CardHeader title="Top losers" subtitle="Shares that went down the most since the previous day" explain="losers" reading={moversReading(ov.losers, 'losers')} />
                </div>
                <MoversTable rows={ov.losers} compact caption="Top losers" />
                <DataFooter meta={meta} />
              </Card>
              <div className="space-y-6">
                <Card>
                  <CardHeader title="Market breadth" subtitle="How many companies went up vs down" explain="breadth" reading={breadthReading(ov.breadth)} action={<Activity className="size-4 text-slate-500" />} />
                  <BreadthBar breadth={ov.breadth} />
                </Card>
                <Card>
                  <CardHeader title="Volatility" explain="volatility" reading={vixReading(ov.volatility)} action={<Gauge className="size-4 text-slate-500" />} />
                  <dl className="space-y-2 text-sm">
                    <div className="flex justify-between"><dt className="text-slate-400"><Term k="indiaVix">India VIX (worry meter)</Term></dt><dd className="tabular-nums text-slate-100">{formatNumber(ov.volatility?.indiaVix)} <span className="text-xs text-slate-500">({formatPct(ov.volatility?.indiaVixChangePct)})</span></dd></div>
                    <div className="flex justify-between"><dt className="text-slate-400"><Term k="realisedVol">How much NIFTY 50 moved (last 1 month, yearly rate)</Term></dt><dd className="tabular-nums text-slate-100">{ov.volatility?.nifty20dRealizedVolPct != null ? `${formatNumber(ov.volatility.nifty20dRealizedVolPct)}%` : '—'}</dd></div>
                  </dl>
                  <p className="mt-3 text-xs text-slate-500">Market sentiment (news NLP) arrives in Phase 4.</p>
                </Card>
              </div>
            </div>

            <Card>
              <CardHeader title="Sector performance" subtitle="Average change of our companies in each type of business (hover a bar for details)" explain="sectorPerformance" reading={sectorReading(ov.sectors)} />
              <SectorBars sectors={ov.sectors} />
              <DataFooter meta={meta} />
            </Card>
          </>
        )}
      </MarketStates>
    </div>
  );
}
