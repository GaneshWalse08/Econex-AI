import DataFooter from '../../components/feedback/DataFooter.jsx';
import MarketStates from '../../components/market/MarketStates.jsx';
import MoversTable from '../../components/market/MoversTable.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { useLiveResource } from '../../hooks/useLiveResource.js';
import { marketService } from '../../services/market.service.js';

export default function MoversPage() {
  const gainers = useLiveResource(() => marketService.gainers(10), []);
  const losers = useLiveResource(() => marketService.losers(10), []);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Gainers & losers</h1>
        <p className="mt-1 text-sm text-slate-400">% change = (latest price − previous close) / previous close × 100. Previous close comes from stored daily bars.</p>
      </div>
      <Card>
        <CardHeader title="Top 10 gainers" />
        <MarketStates {...gainers}>{gainers.data && <><MoversTable rows={gainers.data.data} caption="Top 10 gainers" /><DataFooter meta={gainers.data.meta} /></>}</MarketStates>
      </Card>
      <Card>
        <CardHeader title="Top 10 losers" />
        <MarketStates {...losers}>{losers.data && <><MoversTable rows={losers.data.data} caption="Top 10 losers" /><DataFooter meta={losers.data.meta} /></>}</MarketStates>
      </Card>
    </div>
  );
}
