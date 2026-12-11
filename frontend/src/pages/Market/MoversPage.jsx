import DataFooter from '../../components/feedback/DataFooter.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import MarketStates from '../../components/market/MarketStates.jsx';
import MoversTable from '../../components/market/MoversTable.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { useLiveResource } from '../../hooks/useLiveResource.js';
import { moversReading } from '../../content/readings.js';
import { marketService } from '../../services/market.service.js';

export default function MoversPage() {
  const gainers = useLiveResource(() => marketService.gainers(10), []);
  const losers = useLiveResource(() => marketService.losers(10), []);
  return (
    <div className="space-y-6">
      <PageIntro page="movers" title="Gainers & losers">
        <p className="mt-1 text-xs text-slate-500">% change = (latest price − previous close) ÷ previous close × 100. Previous close comes from stored daily bars.</p>
      </PageIntro>
      <Card>
        <CardHeader title="Top 10 gainers" explain="gainers" reading={moversReading(gainers.data?.data, 'gainers')} />
        <MarketStates {...gainers}>{gainers.data && <><MoversTable rows={gainers.data.data} caption="Top 10 gainers" /><DataFooter meta={gainers.data.meta} /></>}</MarketStates>
      </Card>
      <Card>
        <CardHeader title="Top 10 losers" explain="losers" reading={moversReading(losers.data?.data, 'losers')} />
        <MarketStates {...losers}>{losers.data && <><MoversTable rows={losers.data.data} caption="Top 10 losers" /><DataFooter meta={losers.data.meta} /></>}</MarketStates>
      </Card>
    </div>
  );
}
