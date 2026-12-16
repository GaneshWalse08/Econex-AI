import { useState } from 'react';
import { Link } from 'react-router';
import { chartColors } from '../../charts/theme.js';
import NewsCredit from '../../components/feedback/NewsCredit.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import CollapsibleCard from '../../components/ui/CollapsibleCard.jsx';
import PastNewsTest from './PastNewsTest.jsx';
import { moodText, recordReading, SECTOR_MATCH, SECTOR_MOOD, sectorReading, sectorsReading, SENTIMENT } from '../../content/newsReadings.js';
import { SECTOR_DRIVERS } from '../../content/sectorDrivers.js';
import { useAsync } from '../../hooks/useAsync.js';
import { newsService } from '../../services/ml.service.js';
import { cn } from '../../utils/cn.js';
import { formatDateIST, formatPct } from '../../utils/format.js';

const PERIODS = [[1, 'Latest day'], [5, '5 trading days'], [20, '20 trading days']];
const day = (d) => formatDateIST(`${d}T12:00:00Z`);

function Pct({ v }) {
  return <span className={cn('tabular-nums', v > 0 ? 'text-gain' : v < 0 ? 'text-loss' : 'text-slate-300')}>{formatPct(v, 2)}</span>;
}

function Mix({ s }) {
  const parts = [['positive', chartColors.gain], ['neutral', chartColors.neutralBand], ['negative', chartColors.loss]];
  return (
    <div>
      <p className="mb-1 text-[11px] text-slate-400">{s.newsCount} headline{s.newsCount === 1 ? '' : 's'}</p>
      <div className="flex h-2 w-full gap-[2px] overflow-hidden rounded-full" aria-hidden>
        {parts.filter(([k]) => s[k]).map(([k, c]) => <div key={k} style={{ flexGrow: s[k], background: c }} />)}
      </div>
      <p className="mt-1 text-[11px] text-slate-400">{s.positive} good · {s.neutral} neutral · {s.negative} bad</p>
    </div>
  );
}

function Details({ s, market }) {
  return (
    <div className="mt-3 space-y-4 rounded-xl border border-white/5 bg-ink-900/60 p-4">
      {SECTOR_DRIVERS[s.sector] && <p className="text-xs text-slate-300"><span className="font-semibold text-slate-200">What usually moves it:</span> {SECTOR_DRIVERS[s.sector]}</p>}
      <div>
        <h4 className="text-xs font-semibold text-slate-200">Latest headlines</h4>
        <ul className="mt-1 space-y-2">
          {s.headlines.map((h) => (
            <li key={h.id} className="text-xs">
              <a href={h.url} target="_blank" rel="noreferrer" className="break-words text-slate-100 hover:text-sky-200">{h.title}</a>
              <p className="text-[11px] text-slate-500">{SENTIMENT[h.sentiment]?.label ?? 'Not read yet'} for this sector · {h.region} · {h.domain} · {formatDateIST(h.publishedAt)}</p>
            </li>
          ))}
        </ul>
        <Link to={`/news?sector=${encodeURIComponent(s.sector)}`} className="mt-2 inline-block text-xs text-sky-300 hover:text-sky-200">All {s.sector} news →</Link>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-xs">
          <caption className="pb-1 text-left font-semibold text-slate-200">Day by day</caption>
          <thead>
            <tr className="text-left text-[11px] text-slate-500">
              <th className="py-1 font-medium">Trading day</th>
              <th className="px-2 py-1 text-right font-medium">Headlines</th>
              <th className="px-2 py-1 text-right font-medium">Average mood</th>
              <th className="py-1 text-right font-medium">{market ? 'NIFTY 50' : 'vs NIFTY 50'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {[...s.daily].reverse().map((r) => (
              <tr key={r.date}>
                <td className="py-1.5 text-slate-200">{day(r.date)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-slate-300">{r.newsCount}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-slate-300">{moodText(r.meanScore)}</td>
                <td className="py-1.5 text-right">{r.closed ? <Pct v={market ? r.movePct : r.relativePct} /> : <span className="text-slate-500">not closed yet</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Sector({ s }) {
  const [open, setOpen] = useState(false);
  const market = s.sector === 'Whole market';
  const mood = SECTOR_MOOD[s.mood];
  return (
    <li className="py-4">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-100">{s.sector}</h3>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Badge tone={mood.tone}>{mood.label}</Badge>
            {SECTOR_MATCH[s.match] && <Badge>{SECTOR_MATCH[s.match]}</Badge>}
          </div>
        </div>
        <Mix s={s} />
        <div>
          <p className="text-[11px] text-slate-400">{market ? 'NIFTY 50 moved' : 'Sector shares moved'}</p>
          <p className="text-sm"><Pct v={s.movePct} /></p>
          {!market && <p className="text-[11px] text-slate-400"><Pct v={s.relativePct} /> vs NIFTY 50</p>}
        </div>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-slate-300">{sectorReading(s)}</p>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="mt-2 text-left text-xs text-sky-300 hover:text-sky-200">
        {open ? 'Hide details' : `Headlines and day by day: ${s.sector}`}
      </button>
      {open && <Details s={s} market={market} />}
    </li>
  );
}

export default function NewsImpactPage() {
  const [days, setDays] = useState(5);
  const res = useAsync(() => newsService.sectors(days), [days]);
  const d = res.data?.data;
  const withNews = d?.sectors.filter((s) => s.newsCount) ?? [];
  const quiet = d?.sectors.filter((s) => !s.newsCount) ?? [];
  const ready = !res.loading && !res.error;
  return (
    <div className="space-y-6">
      <PageIntro page="newsImpact" title="News impact by sector" />
      <p className="rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-2.5 text-xs text-amber-200">
        Shows news and share prices side by side. It does not prove the news caused the move, and it is not a trading signal.
      </p>
      <div role="group" aria-label="Period" className="flex flex-wrap gap-2">
        {PERIODS.map(([n, label]) => (
          <button key={n} type="button" aria-pressed={days === n} onClick={() => setDays(n)}
            className={cn('rounded-lg px-3 py-1.5 text-xs', days === n ? 'bg-sky-500/20 text-sky-200' : 'bg-white/5 text-slate-300 hover:bg-white/10')}>{label}</button>
        ))}
      </div>
      {res.loading && <LoadingState label="Loading sectors…" />}
      {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
      {ready && res.data && !d && <Card><EmptyState title="No sector news yet" description="Sectors appear here after the first news collection." /></Card>}
      {ready && d && (
        <>
          <Card>
            <CardHeader title="Sectors in the news" subtitle={d.from === d.to ? day(d.from) : `${day(d.from)} to ${day(d.to)}`} explain="sectorImpact" reading={sectorsReading(d)} />
            {withNews.length ? <ul className="divide-y divide-white/5">{withNews.map((s) => <Sector key={s.sector} s={s} />)}</ul> : <EmptyState title="No sector news in this period" />}
            {quiet.length > 0 && <p className="mt-2 border-t border-white/5 pt-3 text-[11px] text-slate-400">No headlines in this period: {quiet.map((s) => s.sector).join(', ')}.</p>}
          </Card>
          <CollapsibleCard title="Does the news mood match the prices?" explain="sectorRecord">
            <PastNewsTest />
            <h3 className="mt-5 text-xs font-semibold text-slate-200">Since live collection started</h3>
            <ul className="mt-1 space-y-2 text-xs text-slate-300">
              <li><Term k="sameDay">Same day</Term>: {recordReading(d.record.sameDay)}</li>
              <li><Term k="nextDay">Next day</Term>: {recordReading(d.record.nextDay)}</li>
            </ul>
          </CollapsibleCard>
          <Card>
            <NewsCredit sources={d.sources} />
            <p className="mt-2 text-[11px] text-slate-500">Share prices: Yahoo Finance.{d.lastClose ? ` Last closing price used: ${day(d.lastClose)}.` : ''}</p>
          </Card>
        </>
      )}
    </div>
  );
}
