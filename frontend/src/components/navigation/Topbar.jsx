import { LogOut, Menu } from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router';
import { logout, selectAuth } from '../../redux/slices/authSlice.js';
import Button from '../ui/Button.jsx';

export default function Topbar({ onMenu }) {
  const { user } = useSelector(selectAuth);
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await dispatch(logout());
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-white/5 bg-ink-900/80 px-4 backdrop-blur lg:px-8">
      <button className="rounded-lg p-2 text-slate-300 hover:bg-white/5 lg:hidden" onClick={onMenu} aria-label="Open navigation">
        <Menu className="size-5" />
      </button>
      <p className="hidden text-xs text-slate-500 sm:block">Research prototype · Not investment advice</p>
      <div className="ml-auto flex items-center gap-3">
        <div className="text-right">
          <p className="text-sm font-medium text-slate-100">{user?.name}</p>
          <p className="text-xs text-slate-500">{user?.email}</p>
        </div>
        <div className="grid size-9 place-items-center rounded-full bg-brand-500/15 text-sm font-semibold text-brand-300" aria-hidden>
          {user?.name?.[0]?.toUpperCase()}
        </div>
        <Button variant="ghost" onClick={handleLogout} aria-label="Log out" className="px-2.5">
          <LogOut className="size-4" />
        </Button>
      </div>
    </header>
  );
}
