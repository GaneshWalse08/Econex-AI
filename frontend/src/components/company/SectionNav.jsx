const SECTIONS = [
  ['overview', 'Summary'], ['chart', 'Chart'], ['analysis', 'Analysis'], ['peers', 'Peers'], ['quarters', 'Quarters'],
  ['pnl', 'Profit & Loss'], ['balance-sheet', 'Balance Sheet'], ['cash-flow', 'Cash Flow'], ['ratios', 'Ratios'],
  ['shareholding', 'Investors'], ['health', 'Financial health'], ['esg', 'ESG'],
];

/** Sticky jump links so the long company page stays easy to move around. */
export default function SectionNav() {
  return (
    <nav aria-label="Company page sections" className="sticky top-0 z-20 -mx-1 overflow-x-auto rounded-xl border border-white/5 bg-ink-900/95 px-1 backdrop-blur">
      <ul className="flex gap-1 py-1.5 text-xs">
        {SECTIONS.map(([id, label]) => (
          <li key={id}>
            <a href={`#${id}`} className="block whitespace-nowrap rounded-md px-3 py-1.5 text-slate-400 hover:bg-white/5 hover:text-slate-100">{label}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
