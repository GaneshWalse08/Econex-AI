import { useSelector } from 'react-redux';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { selectAuth } from '../../redux/slices/authSlice.js';
import { formatDateTimeIST } from '../../utils/format.js';

export default function SettingsPage() {
  const { user } = useSelector(selectAuth);
  const rows = [
    ['Name', user?.name],
    ['Email', user?.email],
    ['Role', user?.role],
    ['Member since', user?.createdAt ? formatDateTimeIST(user.createdAt) : '—'],
  ];
  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold text-white">Settings</h1>
      <Card>
        <CardHeader title="Account" subtitle="Investor preferences and consent controls arrive with the profiling module (Phase 6)" />
        <dl className="divide-y divide-white/5 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between py-2.5">
              <dt className="text-slate-400">{k}</dt>
              <dd className="text-slate-100">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}
