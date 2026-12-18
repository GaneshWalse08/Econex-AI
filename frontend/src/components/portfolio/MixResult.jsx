import { useState } from 'react';
import { CHOICES, leftOutReading, marketReading, mixReading } from '../../content/portfolioReadings.js';
import { formatNumber } from '../../utils/format.js';
import DataFooter from '../feedback/DataFooter.jsx';
import Explain from '../help/Explain.jsx';
import { Card, CardHeader } from '../ui/Card.jsx';
import { Disclosure } from '../ui/CollapsibleCard.jsx';
import { CompareTable, HoldingsTable, PastTest, SavePortfolio, SectorMix } from './PortfolioParts.jsx';
import { ChoiceCards, CircleAndList, companyColours } from './SimpleParts.jsx';

const Detail = ({ title, explain, children }) => (
  <Disclosure className="py-3" title={title} titleClass="text-sm text-slate-200">{explain && <Explain id={explain} />}{children}</Disclosure>
);

const money = (v) => `₹${formatNumber(v, 0)}`;

/** A newly built or suggested portfolio (`single`: only its own split, without a choice of styles): choose a style, see what to buy, save. Everything else is under "More details". */
export default function MixResult({ r, order, start, amount, source, nameFor, settings, ownLimits = false, single = false }) {
  const [chosen, setChosen] = useState(start);
  const mix = r.methods[chosen]?.holdings ? r.methods[chosen] : r.methods.equal;
  const options = order.filter((m) => r.methods[m]);
  const errors = Object.fromEntries(options.filter((m) => r.methods[m].error).map((m) => [m, `Not possible: ${r.methods[m].error}`]));
  const look = companyColours(...(single ? [mix.holdings] : options.map((m) => r.methods[m].holdings ?? [])));
  // A limit that ECONEX had to raise matters only to someone who chose it.
  const notes = leftOutReading(ownLimits ? r : { ...r, limits: null }, r.names);
  return (
    <>
      <Card>
        <CardHeader title={single ? `How your ${money(amount)} is divided` : 'Your portfolio'} subtitle={`Each slice is one company.${single ? '' : ' Choose a style and the circle changes.'}`} />
        {!single && <ChoiceCards label="Style of portfolio" names="mix" options={options} value={mix.method} onChange={setChosen} errors={errors} />}
        <div className="mt-6"><CircleAndList key={mix.method} holdings={mix.holdings} cash={mix.cash} total={mix.invested + mix.cash} look={look} /></div>
        <p className="mt-5 border-t border-white/5 pt-4 text-sm leading-relaxed text-slate-300">{mixReading(mix, amount)}</p>
        {notes.length > 0 && <ul className="mt-3 space-y-1 text-xs text-amber-200">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        {r.tooDear?.length > 0 && <p className="mt-3 text-xs leading-relaxed text-slate-400">Left out at this amount, because one share costs too much: {r.tooDear.map((t) => `${r.names?.[t.symbol] ?? t.symbol} (${money(t.price)})`).join(', ')}. With a larger amount they are included.</p>}
        {mix.notBought?.length > 0 && <p className="mt-2 text-xs text-amber-300">Not included, because one share costs more than its part of the money: {mix.notBought.map((s) => r.names?.[s] ?? s).join(', ')}. A larger amount would include them.</p>}
        <div className="mt-5 border-t border-white/5 pt-4">
          <p className="mb-3 text-sm font-semibold text-slate-100">Do you like it? Save it</p>
          <SavePortfolio key={mix.method} mix={mix} method={mix.method} source={source} settings={settings} defaultName={nameFor(mix.method)} />
        </div>
      </Card>
      <Card>
        <Disclosure heading="h2" title="More details" note="Exact numbers, business types and tests. You do not need these to decide." titleClass="text-sm font-semibold text-slate-100">
          <div className="divide-y divide-white/5">
            <Detail title="Compare the styles in numbers" explain="portfolioCompare"><CompareTable result={r} order={options} chosen={mix.method} names={CHOICES} /></Detail>
            <Detail title="Exact prices and risk of each share" explain="portfolioHoldings"><HoldingsTable mix={mix} sectors={r.sectors} /></Detail>
            <Detail title="Money per business type"><SectorMix sectors={mix.facts.sectors} /></Detail>
            <Detail title="Market conditions used" explain="portfolioMarket"><p className="text-xs leading-relaxed text-slate-300">{marketReading(r.market)}</p></Detail>
            <Detail title="How these methods were tested on 2018–2026" explain="portfolioTests"><PastTest /></Detail>
          </div>
        </Disclosure>
        <DataFooter source="Yahoo Finance prices; ESG scores from BRSR filings" asOf={r.pricesAsOf} />
      </Card>
    </>
  );
}
