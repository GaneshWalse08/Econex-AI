import { Link, Outlet } from 'react-router';
import Logo from '../components/ui/Logo.jsx';

export default function AuthLayout() {
  return (
    <div className="grid min-h-full lg:grid-cols-2">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Link to="/" aria-label="ECONEX AI home"><Logo /></Link>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm"><Outlet /></div>
        </div>
      </div>
      <div className="relative hidden overflow-hidden bg-ink-950 lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(16,185,129,0.25),transparent_60%)]" />
        <div className="relative flex h-full flex-col justify-end p-12">
          <blockquote className="max-w-md text-2xl font-semibold leading-snug text-white">
            Financial performance, sustainability evidence and your own goals — analysed together, explained transparently.
          </blockquote>
          <p className="mt-4 text-sm text-slate-400">Every score shows its breakdown. Every prediction shows its evaluation.</p>
        </div>
      </div>
    </div>
  );
}
