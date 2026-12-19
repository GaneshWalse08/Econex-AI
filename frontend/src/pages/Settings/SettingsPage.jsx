import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import PageIntro, { BeginnerToggle } from '../../components/help/PageIntro.jsx';
import Button from '../../components/ui/Button.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { logoutEverywhere, selectAuth } from '../../redux/slices/authSlice.js';
import { formatDateTimeIST } from '../../utils/format.js';

function LogoutEverywhere() {
  const dispatch = useDispatch();
  const [state, setState] = useState({ busy: false, error: null });
  const run = async () => {
    setState({ busy: true, error: null });
    const res = await dispatch(logoutEverywhere());
    // On success the app goes to the login page by itself.
    if (logoutEverywhere.rejected.match(res)) setState({ busy: false, error: res.payload?.message ?? 'something went wrong' });
  };
  return (
    <Card>
      <CardHeader title="Log out on all devices" subtitle="Ends every login of your account, this one too" explain="logoutEverywhere" />
      <Button variant="secondary" loading={state.busy} onClick={run}>Log out everywhere</Button>
      {state.error && <p role="alert" className="mt-3 text-sm text-loss">Not done: {state.error} Your other devices may still be logged in.</p>}
    </Card>
  );
}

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
      <PageIntro page="settings" title="Settings" />
      <Card>
        <CardHeader title="Learning mode" subtitle="Plain-language help on every page" explain="learningMode" action={<BeginnerToggle />} />
      </Card>
      <Card>
        <CardHeader title="Account" subtitle="Your goals and risk answers are on the Investor Profile page" explain="account" />
        <dl className="divide-y divide-white/5 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between py-2.5">
              <dt className="text-slate-400">{k}</dt>
              <dd className="text-slate-100">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <LogoutEverywhere />
    </div>
  );
}
