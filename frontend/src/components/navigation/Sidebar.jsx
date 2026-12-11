import { NavLink } from 'react-router';
import { navGroups } from '../../routes/navigation.js';
import { cn } from '../../utils/cn.js';
import Logo from '../ui/Logo.jsx';

const CURRENT_PHASE = 1;

export default function Sidebar({ open, onNavigate }) {
  return (
    <aside
      className={cn(
        'fixed inset-y-0 left-0 z-40 w-64 overflow-y-auto border-r border-white/5 bg-ink-950 px-3 pb-6 transition-transform lg:translate-x-0',
        open ? 'translate-x-0' : '-translate-x-full',
      )}
      aria-label="Main navigation"
    >
      <div className="sticky top-0 bg-ink-950 px-2 py-5"><Logo /></div>
      <nav className="space-y-5">
        {navGroups.map((group) => (
          <div key={group.label}>
            <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{group.label}</p>
            <ul className="space-y-0.5">
              {group.items.map(({ path, label, icon: Icon, phase }) => (
                <li key={path}>
                  <NavLink
                    to={path}
                    end
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        'group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors',
                        isActive ? 'bg-brand-500/10 text-brand-300' : 'text-slate-400 hover:bg-white/5 hover:text-slate-100',
                      )
                    }
                  >
                    <Icon className="size-4 shrink-0" aria-hidden />
                    <span className="truncate">{label}</span>
                    {phase > CURRENT_PHASE && (
                      <span className="ml-auto rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-500" title={`Planned for phase ${phase}`}>
                        P{phase}
                      </span>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  );
}
