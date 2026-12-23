import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  PlusCircle,
  History,
  Users,
  Wallet,
  BarChart3,
  Target,
  FileDown,
  Settings,
  LogOut,
  Flame,
  Menu,
  X,
  Clock,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import { nowIST } from '@/lib/datetime';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/add-earnings', label: 'Add Tournament', icon: PlusCircle },
  { to: '/earnings', label: 'Tournament History', icon: History },
  { to: '/players', label: 'Players', icon: Users },
  { to: '/dividends', label: 'Dividends', icon: Wallet },
  { to: '/match-analysis', label: 'Match Analysis', icon: Target },
  { to: '/statistics', label: 'Statistics', icon: BarChart3 },
  { to: '/reports', label: 'Reports', icon: FileDown },
  { to: '/settings', label: 'Settings', icon: Settings },
];



export function AppLayout() {
  const { user, signOut, isAuthorizedAdmin } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const visibleNav = NAV_ITEMS.filter(i => isAuthorizedAdmin || !['/add-earnings','/settings'].includes(i.to));
  const mobileItems = visibleNav.filter(i => ['/', '/earnings', '/players', '/dividends'].includes(i.to));

  const currentPage =
    NAV_ITEMS.find((item) =>
      item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to)
    )?.label ?? 'Dashboard';

  return (
    <div className="arena-shell flex min-h-screen text-zinc-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-zinc-800/80 bg-[#111824]">
        <div className="flex h-16 items-center gap-3 border-b border-zinc-800/80 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500 to-yellow-300 shadow-lg shadow-amber-950/50">
            <Flame className="h-5 w-5 text-slate-950" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-tight text-zinc-100">
              Free Fire MAX
            </p>
            <p className="truncate text-[11px] font-medium text-amber-400">
              Squad Earnings Manager
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {visibleNav.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-all',
                  isActive
                    ? 'bg-gradient-to-r from-amber-500/20 to-yellow-400/10 text-amber-400 border border-amber-500/30'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100 border border-transparent'
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-zinc-800/80 p-4">
          <div className="mb-3 rounded-lg bg-[#141b25]/80 px-3 py-2.5">
            <p className="text-[11px] uppercase tracking-wider text-zinc-500">{isAuthorizedAdmin ? 'Administrator' : 'Viewer · Read only'}</p>
            <p className="truncate text-xs font-medium text-zinc-200">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={() => signOut()}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-400"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 flex w-72 flex-col border-r border-zinc-800 bg-[#111824] shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-zinc-800 px-5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500 to-yellow-300">
                  <Flame className="h-4 w-4 text-slate-950" />
                </div>
                <span className="text-sm font-bold text-zinc-100">FF MAX Manager</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {visibleNav.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/'}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium',
                      isActive
                        ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                        : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
                    )
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>
            <div className="border-t border-zinc-800 p-4">
              <p className="mb-2 truncate text-xs text-zinc-400">{user?.email}</p>
              <button
                type="button"
                onClick={() => signOut()}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-red-400"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-zinc-800/80 bg-[#0b1018]/95 px-4 backdrop-blur-md lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-zinc-800 p-2 text-zinc-300 hover:bg-zinc-900 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-base font-bold tracking-tight text-zinc-100 sm:text-lg">
                {currentPage}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-1.5 rounded-full border border-zinc-800 bg-[#141b25] px-3 py-1 text-xs text-zinc-300">
              <Clock className="h-3.5 w-3.5 text-amber-400" />
              <span className="tabular-nums">{nowIST().format('DD MMM YYYY, hh:mm A')} IST</span>
            </div>
            {isAuthorizedAdmin && <NavLink
              to="/add-earnings"
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-yellow-300 px-3.5 py-2 text-xs font-semibold text-slate-950 shadow-md shadow-amber-950/30 transition hover:from-amber-400 hover:to-yellow-200"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Add Tournament</span>
              <span className="sm:hidden">Add</span>
            </NavLink>}
          </div>
        </header>

        <main className="min-w-0 flex-1 px-3 py-5 pb-24 sm:px-6 lg:px-8 lg:pb-10">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>

        {/* Mobile Bottom Navigation */}
        <nav className="arena-bottom fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-zinc-800 bg-[#111824]/95 px-2 py-2 backdrop-blur-md lg:hidden">
          {mobileItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center gap-1 rounded-lg min-w-14 px-2 py-2 text-[11px] font-medium transition',
                  isActive ? 'text-amber-400' : 'text-zinc-400'
                )
              }
            >
              <Icon className="h-5 w-5" />
              <span>{to === '/' ? 'Home' : to === '/earnings' ? 'History' : label}</span>
            </NavLink>
          ))}
          <button type="button" onClick={() => setMobileMenuOpen(true)} className="flex min-w-14 flex-col items-center gap-1 rounded-lg px-2 py-2 text-[11px] text-zinc-400" aria-label="More navigation"><Menu className="h-5 w-5" />More</button>
        </nav>
      </div>
    </div>
  );
}
