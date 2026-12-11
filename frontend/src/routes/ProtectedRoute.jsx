import { useSelector } from 'react-redux';
import { Navigate, Outlet, useLocation } from 'react-router';
import { LoadingState } from '../components/feedback/States.jsx';
import { selectAuth } from '../redux/slices/authSlice.js';

/** Waits for the session check, then either renders the app or redirects to /login. */
export function ProtectedRoute() {
  const { status } = useSelector(selectAuth);
  const location = useLocation();
  if (status === 'idle' || status === 'checking') return <LoadingState label="Checking your session…" />;
  if (status !== 'authenticated') return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

/** For login/register: signed-in users are sent to the dashboard. */
export function GuestRoute() {
  const { status } = useSelector(selectAuth);
  if (status === 'authenticated') return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}
