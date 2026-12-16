import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { CATEGORY, feedReading, SENTIMENT } from '../../content/newsReadings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { newsService } from '../../services/ml.service.js';
import { formatDateIST, formatNumber, formatTimeIST } from '../../utils/format.js';

const sel = 'max-w-full rounded-lg border border-white/10 bg-ink-900 px-2 py-1.5 text-xs text-slate-200';
const NONE = { sector: '', sentiment: '', region: '', day: '', q: '' };

function Item({ a, sector, onSector }) {
  const own = a.sectors.find((s) => s.sector === sector); // with a sector chosen, show the mood for that sector
  const v = SENTIMENT[own?.sentiment ?? a.sentiment];
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-400">
        {v ? <Badge tone={v.tone}>{v.label}</Badge> : <Badge>not read yet</Badge>}
        <span>{a.region === 'World' ? 'World' : 'India'}{CATEGORY[a.category] ? ` · ${CATEGORY[a.category]}` : ''}</span>
        <span>· {a.domain ?? 'unknown source'} · {formatTimeIST(a.publishedAt)} IST</span>
      </div>
      <a href={a.url} target="_blank" rel="noreferrer" className="mt-1 block break-words text-sm font-medium text-slate-100 hover:text-sky-200">{a.title}</a>
      {a.summary && <p className="mt-1 break-words text-xs leading-relaxed text-slate-400">{a.summary}</p>}
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
        {a.sectors.length === 0 && <span className="text-slate-500">General news: no sector</span>}
        {a.sectors.map((s) => (
          <button key={s.sector} type="button" onClick={() => onSector(s.sector)} title={`Show all ${s.sector} news`}
            className="rounded-full bg-white/5 px-2 py-0.5 text-slate-300 hover:bg-white/10">
            {s.sector}: {SENTIMENT[s.sentiment]?.label.toLowerCase() ?? 'not read yet'}
          </button>
        ))}
        {a.companies.length > 0 && <span className="text-slate-500">Names {a.companies.map((c) => c.symbol).join(', ')}</span>}
      </div>
    </li>
  );
}

/** Every collected article, not only those about the companies ECONEX scores. */
export default function AllNewsCard() {
  const [params] = useSearchParams();
  const [filter, setFilter] = useState({ ...NONE, sector: params.get('sector') ?? '' });
  const [typed, setTyped] = useState('');
  const [page, setPage] = useState(1);
  const change = (patch) => { setFilter((f) => ({ ...f, ...patch })); setPage(1); };
  const search = typed.trim();
  useEffect(() => {
    if (search === filter.q) return undefined;
    const t = setTimeout(() => change({ q: search }), 400);
    return () => clearTimeout(t);
  }, [search, filter.q]);
  const query = { ...Object.fromEntries(Object.entries(filter).filter(([, v]) => v)), page };
  const res = useAsync(() => newsService.feed(query), [JSON.stringify(query)]);
  const d = res.data?.data;
  const active = Object.values(filter).some(Boolean);
  const days = [];
  for (const a of d?.items ?? []) {
    const label = formatDateIST(a.publishedAt);
    if (days.at(-1)?.label === label) days.at(-1).items.push(a); else days.push({ label, items: [a] });
  }
  const sectors = [...new Set([...(d?.sectors ?? []), ...(filter.sector ? [filter.sector] : [])])].sort();
  const btn = 'rounded-lg bg-white/5 px-3 py-1.5 text-slate-200 hover:bg-white/10 disabled:opacity-40';
  return (
    <Card>
      <CardHeader title="All news" subtitle="Everything collected, newest first" explain="newsFeed" />
      {d && <p className="mb-3 text-xs text-slate-300">{feedReading(d)}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Search news" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={80} placeholder="Search news" className={`${sel} w-40 placeholder:text-slate-500`} />
        <select aria-label="Filter by sector" value={filter.sector} onChange={(e) => change({ sector: e.target.value })} className={sel}>
          <option value="">All sectors</option>
          {sectors.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select aria-label="Filter news by mood" value={filter.sentiment} onChange={(e) => change({ sentiment: e.target.value })} className={sel}>
          <option value="">Good and bad</option>
          {Object.entries(SENTIMENT).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <select aria-label="Filter by region" value={filter.region} onChange={(e) => change({ region: e.target.value })} className={sel}>
          <option value="">India and world</option>
          <option value="India">India</option>
          <option value="World">World</option>
        </select>
        <input type="date" aria-label="Filter by day" value={filter.day} onChange={(e) => change({ day: e.target.value })} className={`${sel} [color-scheme:dark]`} />
        {active && <button type="button" onClick={() => { setTyped(''); change(NONE); }} className="text-xs text-sky-300 hover:text-sky-200">Clear</button>}
      </div>
      {res.loading && <LoadingState label="Loading news…" />}
      {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
      {d && !res.loading && !res.error && (
        <>
          {active && <p className="mt-3 text-xs text-slate-400">{formatNumber(d.total, 0)} matching article{d.total === 1 ? '' : 's'}</p>}
          {days.length === 0 && <EmptyState title={active ? 'No matching news' : 'No news collected yet'} description={active ? 'Try fewer filters.' : 'Articles appear here after the first collection.'} />}
          {days.map((g) => (
            <section key={g.label} aria-label={g.label} className="mt-4">
              <h3 className="text-xs font-semibold text-slate-300">{g.label}</h3>
              <ul className="divide-y divide-white/5">{g.items.map((a) => <Item key={a.id} a={a} sector={filter.sector} onSector={(s) => change({ sector: s })} />)}</ul>
            </section>
          ))}
          {d.pages > 1 && (
            <nav aria-label="News pages" className="mt-3 flex items-center justify-between text-xs">
              <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className={btn}>Newer</button>
              <span className="tabular-nums text-slate-400">Page {d.page} of {d.pages}</span>
              <button type="button" disabled={page >= d.pages} onClick={() => setPage(page + 1)} className={btn}>Older</button>
            </nav>
          )}
        </>
      )}
    </Card>
  );
}
