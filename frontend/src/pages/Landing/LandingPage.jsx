import { ArrowRight, BrainCircuit, Leaf, Scale, ShieldCheck, Sparkles, TriangleAlert } from 'lucide-react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router';
import Logo from '../../components/ui/Logo.jsx';
import { selectAuth } from '../../redux/slices/authSlice.js';

const pillars = [
  { icon: Leaf, title: 'Transparent ESG scores', text: 'Built from SEBI BRSR disclosures with industry-relative normalisation and an indicator-level breakdown.' },
  { icon: ShieldCheck, title: 'Data reliability, kept separate', text: 'A distinct reliability score tells you how much to trust each ESG number — never blended into performance.' },
  { icon: TriangleAlert, title: 'Evidence-based greenwashing risk', text: 'Claims are checked against retrieved evidence and disclosed metrics, with sources shown.' },
  { icon: BrainCircuit, title: 'News and ESG models, fairly tested', text: 'News sentiment, news impact and ESG prediction models are compared against simple baselines on data they never saw.' },
  { icon: Scale, title: 'ESG-constrained optimisation', text: 'Portfolios sized in whole shares, optimised under your risk, sector and sustainability constraints.' },
  { icon: Sparkles, title: 'Grounded AI explanations', text: 'The assistant answers from platform data with sources, and every number is checked before you see it.' },
];

export default function LandingPage() {
  const { status } = useSelector(selectAuth);
  const authed = status === 'authenticated';

  return (
    <div className="min-h-full bg-ink-900">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <Logo />
        <nav className="flex items-center gap-3 text-sm">
          {authed ? (
            <Link to="/dashboard" className="rounded-lg bg-brand-500 px-4 py-2 font-semibold text-ink-950 hover:bg-brand-400">Open dashboard</Link>
          ) : (
            <>
              <Link to="/login" className="px-3 py-2 text-slate-300 hover:text-white">Sign in</Link>
              <Link to="/register" className="rounded-lg bg-brand-500 px-4 py-2 font-semibold text-ink-950 hover:bg-brand-400">Get started</Link>
            </>
          )}
        </nav>
      </header>

      <section className="relative mx-auto max-w-6xl px-6 pb-20 pt-16 text-center">
        <div className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-80 bg-[radial-gradient(ellipse_at_center,rgba(16,185,129,0.18),transparent_65%)]" />
        <p className="relative inline-flex rounded-full border border-brand-500/30 bg-brand-500/10 px-3 py-1 text-xs font-medium text-brand-300">
          Sustainable investment intelligence for Indian equities
        </p>
        <h1 className="relative mx-auto mt-6 max-w-3xl text-4xl font-semibold tracking-tight text-white sm:text-5xl">
          Invest with evidence — financial, sustainable and <span className="text-brand-400">personal</span>.
        </h1>
        <p className="relative mx-auto mt-5 max-w-2xl text-base text-slate-400">
          ECONEX AI connects market data, ESG disclosures, news, machine learning and portfolio mathematics into one
          explainable platform built around your goals.
        </p>
        <div className="relative mt-8 flex justify-center gap-3">
          <Link to={authed ? '/dashboard' : '/register'} className="inline-flex items-center gap-2 rounded-lg bg-brand-500 px-5 py-3 text-sm font-semibold text-ink-950 hover:bg-brand-400">
            {authed ? 'Go to dashboard' : 'Create free account'} <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-4 px-6 pb-20 sm:grid-cols-2 lg:grid-cols-3">
        {pillars.map(({ icon: Icon, title, text }) => (
          <article key={title} className="rounded-2xl border border-white/5 bg-ink-800/70 p-6">
            <Icon className="size-5 text-brand-400" aria-hidden />
            <h2 className="mt-4 font-semibold text-white">{title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">{text}</p>
          </article>
        ))}
      </section>

      <footer className="border-t border-white/5 py-8 text-center text-xs text-slate-500">
        Academic research prototype · Not investment advice · Not a SEBI-registered adviser · Market data may be delayed
      </footer>
    </div>
  );
}
