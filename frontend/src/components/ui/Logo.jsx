export default function Logo({ className = '' }) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold tracking-tight text-white ${className}`}>
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden>
        <rect width="32" height="32" rx="8" fill="#131a18" />
        <path d="M9 21c0-7 5-11 14-12-1 9-5 14-12 14l-2 2" fill="none" stroke="#10B981" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      ECONEX<span className="text-brand-400">AI</span>
    </span>
  );
}
