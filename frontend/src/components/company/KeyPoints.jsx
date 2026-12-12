import { Building2, Factory, Globe2, Handshake, Layers, ListTree, Users, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import DataFooter from '../feedback/DataFooter.jsx';
import { ErrorState, LoadingState } from '../feedback/States.jsx';
import { useLiveResource } from '../../hooks/useLiveResource.js';
import { stockService } from '../../services/stock.service.js';
import InfoTip from './InfoTip.jsx';

const nf = (d = 0) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: d });
const pct = (v, d = 1) => (v == null ? '—' : `${(v * 100).toFixed(d)}%`);
const crore = (v) => (v == null ? '—' : `₹${nf(0).format(v)} Cr`);

function Block({ icon: Icon, title, tip, children }) {
  return (
    <section className="rounded-xl border border-white/5 bg-ink-900/60 p-4">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-100">
        <Icon className="size-4 text-brand-300" aria-hidden />{title}{tip && <InfoTip title={title}>{tip}</InfoTip>}
      </h3>
      {children}
    </section>
  );
}

function Fact({ label, value }) {
  return (
    <div className="rounded-lg bg-white/[0.03] px-3 py-2">
      <dt className="text-[11px] text-slate-400">{label}</dt>
      <dd className="text-sm font-medium tabular-nums text-slate-100">{value}</dd>
    </div>
  );
}

function ShareBar({ share }) {
  return (
    <div className="mt-1 h-1.5 rounded-full bg-ink-950" aria-hidden>
      <div className="h-1.5 rounded-full bg-brand-500/80" style={{ width: `${Math.min(100, (share ?? 0) * 100)}%` }} />
    </div>
  );
}

function GroupList({ group }) {
  const [q, setQ] = useState('');
  const shown = useMemo(() => group.filter((g) => !q || g.name.toLowerCase().includes(q.toLowerCase())), [group, q]);
  return (
    <details className="mt-3">
      <summary className="cursor-pointer text-xs text-sky-300 hover:text-sky-200">See all {group.length} group companies</summary>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name"
        aria-label="Search group companies"
        className="mt-2 w-full rounded-lg border border-white/10 bg-ink-950 px-3 py-1.5 text-sm text-slate-100 placeholder:text-slate-500" />
      <ul className="mt-2 max-h-64 divide-y divide-white/5 overflow-y-auto text-xs">
        {shown.map((g) => (
          <li key={`${g.name}-${g.category}`} className="flex justify-between gap-3 py-1.5">
            <span className="text-slate-300">{g.name}</span>
            <span className="whitespace-nowrap text-slate-500">{g.category} · {pct(g.shareHeld, 1)}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Content({ doc }) {
  const p = doc.profile;
  const standalone = /standalone/i.test(doc.reportingBoundary ?? '');
  const groupBy = (cat) => p.group.filter((g) => (g.category ?? '').toLowerCase().includes(cat));
  const subs = groupBy('subsidiary');
  const jvs = groupBy('joint venture');
  const assoc = groupBy('associate');
  const holding = groupBy('holding');
  const loc = p.locations ?? {};
  return (
    <div className="space-y-4">
      <p className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-300">
        Everything here is taken from the company’s own Business Responsibility and Sustainability Report for {doc.fiscalYear}, as filed
        with the stock exchange. {standalone
          ? 'This report covers the listed company only (standalone), so shares of turnover do not include its subsidiaries.'
          : 'This report covers the whole group (consolidated).'}
      </p>

      {p.activities?.length > 0 && (
        <Block icon={Layers} title="Business segments" tip="Business activities that together make up at least 90% of turnover, with each one’s share.">
          <ul className="space-y-3">
            {p.activities.map((a) => (
              <li key={a.activity ?? a.description}>
                <div className="flex justify-between gap-3 text-sm"><span className="font-medium text-slate-100">{a.activity}</span><span className="tabular-nums text-slate-200">{pct(a.shareOfTurnover)}</span></div>
                <ShareBar share={a.shareOfTurnover} />
                {a.description && <p className="mt-1 text-xs leading-relaxed text-slate-400">{a.description}</p>}
              </li>
            ))}
          </ul>
        </Block>
      )}

      {p.products?.length > 0 && (
        <Block icon={ListTree} title="Revenue by product or service" tip="Products and services making up at least 90% of turnover. NIC = the government’s National Industrial Classification code.">
          <ul className="space-y-2">
            {p.products.map((x) => (
              <li key={`${x.nicCode}-${x.product}`}>
                <div className="flex justify-between gap-3 text-xs"><span className="text-slate-300">{x.product}{x.nicCode && <span className="text-slate-500"> · NIC {x.nicCode}</span>}</span><span className="tabular-nums text-slate-100">{pct(x.shareOfTurnover)}</span></div>
                <ShareBar share={x.shareOfTurnover} />
              </li>
            ))}
          </ul>
        </Block>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Block icon={Factory} title="Capabilities & footprint" tip="Number of plants and offices, and the markets the company sells to.">
          <dl className="grid grid-cols-2 gap-2">
            <Fact label="Plants in India" value={nf().format(loc.plantsIndia ?? 0)} />
            <Fact label="Plants abroad" value={nf().format(loc.plantsAbroad ?? 0)} />
            <Fact label="Offices in India" value={nf().format(loc.officesIndia ?? 0)} />
            <Fact label="Offices abroad" value={nf().format(loc.officesAbroad ?? 0)} />
            <Fact label="Indian states served" value={p.markets?.states != null ? nf().format(p.markets.states) : '—'} />
            <Fact label="Countries served" value={p.markets?.countries != null ? nf().format(p.markets.countries) : '—'} />
            <Fact label="Exports, share of turnover" value={pct(p.markets?.exportShare)} />
          </dl>
        </Block>
        <Block icon={Users} title="Key metrics" tip="Size figures from the same report.">
          <dl className="grid grid-cols-2 gap-2">
            <Fact label="Employees & workers" value={doc.raw?.employeesTotal != null ? nf().format(doc.raw.employeesTotal) : '—'} />
            <Fact label="Turnover in the report" value={crore(doc.raw?.revenueCr)} />
            <Fact label="Net worth" value={crore(p.netWorthCr)} />
            <Fact label="Paid-up capital" value={crore(p.paidUpCapitalCr)} />
            <Fact label="CSR projects" value={p.csr?.projects ? nf().format(p.csr.projects) : '—'} />
            <Fact label="People reached by CSR" value={p.csr?.beneficiaries ? nf().format(p.csr.beneficiaries) : '—'} />
          </dl>
          {p.exchanges?.length > 0 && <p className="mt-2 text-xs text-slate-400">Listed on: {p.exchanges.join(', ')}</p>}
        </Block>
      </div>

      {p.group?.length > 0 && (
        <Block icon={Building2} title="Group structure (architecture)" tip="Companies the listed company controls or holds a stake in, as listed in its report, with the share it holds.">
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Fact label="Subsidiaries" value={nf().format(subs.length)} />
            <Fact label="Wholly owned" value={nf().format(subs.filter((g) => g.shareHeld === 1).length)} />
            <Fact label="Joint ventures" value={nf().format(jvs.length)} />
            <Fact label="Associates" value={nf().format(assoc.length)} />
          </dl>
          {holding.length > 0 && <p className="mt-2 text-xs text-slate-400">Holding company: {holding.map((h) => h.name).join(', ')}</p>}
          <GroupList group={p.group} />
        </Block>
      )}

      {jvs.length > 0 && (
        <Block icon={Handshake} title="Partnerships (joint ventures)" tip="Businesses run jointly with another company; the % is the listed company’s stake.">
          <ul className="grid gap-1.5 text-xs sm:grid-cols-2">
            {jvs.map((j) => <li key={j.name} className="flex justify-between gap-2 rounded bg-white/[0.03] px-2 py-1.5"><span className="text-slate-300">{j.name}</span><span className="tabular-nums text-slate-400">{pct(j.shareHeld, 1)}</span></li>)}
          </ul>
        </Block>
      )}

      <Block icon={Globe2} title="Company details">
        <dl className="space-y-1 text-xs">
          {p.registeredOffice && <div><dt className="inline text-slate-400">Registered office: </dt><dd className="inline text-slate-300">{p.registeredOffice}</dd></div>}
          {p.website && <div><dt className="inline text-slate-400">Website: </dt><dd className="inline text-slate-300">{p.website}</dd></div>}
          {p.assuranceProvider && <div><dt className="inline text-slate-400">Report checked by: </dt><dd className="inline text-slate-300">{p.assuranceProvider}</dd></div>}
        </dl>
      </Block>
    </div>
  );
}

/** “Key points” pop-up: the company described in its own regulatory filing. */
export default function KeyPoints({ symbol, name, open, onClose }) {
  const ref = useRef(null);
  const res = useLiveResource(() => (open ? stockService.profile(symbol) : Promise.resolve(null)), [symbol, open]);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="keypoints-title"
      className="m-auto max-h-[88vh] w-[min(960px,94vw)] overflow-hidden rounded-2xl border border-white/10 bg-ink-800 p-0 text-slate-200 shadow-2xl backdrop:bg-black/70">
      <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
        <h2 id="keypoints-title" className="text-base font-semibold text-white">Key points · {name}</h2>
        <button type="button" onClick={onClose} aria-label="Close key points" className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-slate-100"><X className="size-5" /></button>
      </div>
      <div className="max-h-[calc(88vh-64px)] overflow-y-auto px-5 py-4">
        {open && res.loading && <LoadingState label="Loading key points…" />}
        {open && res.error && (res.error.status === 404
          ? <p className="text-sm text-slate-400">No BRSR report is loaded for this company yet, so its key points (segments, plants, group companies) are not available.</p>
          : <ErrorState message={res.error.message} onRetry={res.reload} />)}
        {open && res.data?.data && <><Content doc={res.data.data} /><DataFooter meta={res.data.meta} /></>}
      </div>
    </dialog>
  );
}
