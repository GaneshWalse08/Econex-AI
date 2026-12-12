import DataFooter from '../../components/feedback/DataFooter.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import BreadthBar from '../../components/market/BreadthBar.jsx';
import IndexCard from '../../components/market/IndexCard.jsx';
import MarketStates from '../../components/market/MarketStates.jsx';
import MoversTable from '../../components/market/MoversTable.jsx';
import SectorBars from '../../components/market/SectorBars.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { useLiveResource } from '../../hooks/useLiveResource.js';
import { marketService } from '../../services/market.service.js';
import { breadthReading, broadReading, sectorIndicesReading, sectorReading } from '../../content/readings.js';
import { formatPct } from '../../utils/format.js';

export default function MarketOverviewPage() {
  const overview = useLiveResource(() => marketService.overview(), []);
  const active = useLiveResource(() => marketService.active(), []);
  const ov = overview.data?.data;
  const meta = overview.data?.meta;
  const broad = ov?.indices.filter((i) => i.kind === 'broad' || i.kind === 'volatility') ?? [];
  const sectorIdx = ov?.indices.filter((i) => i.kind === 'sector') ?? [];
  const sorted = [...(ov?.sectors ?? [])];

  return (
    <div className="space-y-6">
      <PageIntro page="marketOverview" title="Market overview" />
      <MarketStates {...overview}>
        {ov && (
          <>
            <Card>
              <CardHeader title="Broad market indices" explain="broadIndices" reading={broadReading(ov.indices)} />
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">{broad.map((i) => <IndexCard key={i.symbol} index={i} />)}</div>
              <DataFooter meta={meta} />
            </Card>
            <Card>
              <CardHeader title="Sector indices (NSE)" explain="sectorIndices" reading={sectorIndicesReading(sectorIdx)} />
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">{sectorIdx.map((i) => <IndexCard key={i.symbol} index={i} />)}</div>
              <DataFooter meta={meta} />
            </Card>
            <div className="grid gap-6 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader title="Sector performance" subtitle="Average change of our companies in each type of business (hover a bar for details)" explain="sectorPerformance" reading={sectorReading(ov.sectors)} />
                <SectorBars sectors={ov.sectors} />
              </Card>
              <Card>
                <CardHeader title="Breadth" explain="breadth" reading={breadthReading(ov.breadth)} />
                <BreadthBar breadth={ov.breadth} />
                <div className="mt-6 border-t border-white/5 pt-5"><CardHeader title="Best & worst sectors" explain="bestWorstSectors" /></div>
                <ul className="space-y-1.5 text-sm">
                  {[...sorted.slice(0, 3), ...sorted.slice(-3)].map((s) => (
                    <li key={s.sector} className="flex justify-between"><span className="text-slate-300">{s.sector}</span><span className={s.avgChangePct >= 0 ? 'text-gain' : 'text-loss'}>{formatPct(s.avgChangePct)}</span></li>
                  ))}
                </ul>
              </Card>
            </div>
          </>
        )}
      </MarketStates>
      <MarketStates {...active}>
        {active.data && (
          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader title="Most active by volume" subtitle="Most shares bought and sold" explain="mostActiveVolume" />
              <MoversTable rows={active.data.data.byVolume} compact caption="Most active by volume" />
              <DataFooter meta={active.data.meta} />
            </Card>
            <Card>
              <CardHeader title="Most active by value" subtitle="Most money spent (price × shares traded)" explain="mostActiveValue" />
              <MoversTable rows={active.data.data.byValue} compact caption="Most active by traded value" />
              <DataFooter meta={active.data.meta} />
            </Card>
          </div>
        )}
      </MarketStates>
    </div>
  );
}
