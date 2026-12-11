import { Link } from 'react-router';

export default function NotFoundPage() {
  return (
    <div className="py-20 text-center">
      <p className="text-sm font-semibold text-brand-400">404</p>
      <h1 className="mt-2 text-2xl font-semibold text-white">Page not found</h1>
      <Link to="/dashboard" className="mt-6 inline-block text-sm text-brand-400 hover:text-brand-300">Back to dashboard</Link>
    </div>
  );
}
