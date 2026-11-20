import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  History,
  Wallet,
  LogOut,
  Flame,
  Menu,
  X,
  User,
} from 'lucide-react';
import { usePlayerAuth } from '@/contexts/PlayerAuthContext';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { to: '/player/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/player/earnings', label: 'My Earnings', icon: History },
  { to: '/player/dividends', label: 'My Dividends', icon: Wallet },
];

export function PlayerLayout() {
  const { playerProfile, signOut } = usePlayerAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  const currentPage =
    NAV_ITEMS.find((item) => location.pathname.startsWith(item.to))?.label ?? 'Dashboard';

  return (
    <div className="flex min-h-screen bg-[#09090b] text-zinc-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 border-r border-zinc-800/80 bg-[#0d0d11]">
        <div className="flex h-16 items-center gap-3 border-b border-zinc-800/80 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-red-600 to-orange-500 shadow-lg shadow-orange-950/50">
            <Flame className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-zinc-100">FF MAX Squad</p>
            <p className="text-[10px] text-orange-400">Player Portal</p>
          </div>
        </div>

        {/* Player info */}
        {playerProfile && (
          <div className="border-b border-zinc-800/80 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-orange-500/15 text-orange-400">
                <User className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-zinc-100">{playerProfile.name}</p>
                {playerProfile.free_fire_ign && (
                  <p className="truncate text-[10px] text-zinc-400">{playerProfile.free_fire_ign}</p>
                )}
              </div>
            </div>
          </div>
        )}

        <nav className="flex flex-1 flex-col gap-1 px-3 py-4">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all',
                  isActive
                    ? 'bg-orange-500/15 text-orange-400'
                    : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-100'
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-zinc-800/80 p-3">
          <button
            type="button"
            onClick={signOut}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-zinc-400 transition-all hover:bg-zinc-800/60 hover:text-red-400"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="lg:hidden fixed top-0 left-0 right-0 z-30 flex h-14 items-center justify-between border-b border-zinc-800/80 bg-[#0d0d11] px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-red-600 to-orange-500">
            <Flame className="h-4 w-4 text-white" />
          </div>
          <div>
            <span className="text-sm font-bold text-zinc-100">{currentPage}</span>
            <span className="ml-2 text-[10px] text-orange-400">Player Portal</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
        >
          <Menu className="h-5 w-5" />
        </button>
      </header>

      {/* Mobile Menu Overlay */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="absolute right-0 top-0 bottom-0 w-64 bg-[#0d0d11] border-l border-zinc-800/80 p-4 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <span className="text-sm font-semibold text-zinc-100">Menu</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {playerProfile && (
              <div className="mb-4 flex items-center gap-2.5 rounded-xl bg-zinc-800/50 p-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-orange-500/15 text-orange-400">
                  <User className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-zinc-100">{playerProfile.name}</p>
                  {playerProfile.free_fire_ign && (
                    <p className="truncate text-[10px] text-zinc-400">{playerProfile.free_fire_ign}</p>
                  )}
                </div>
              </div>
            )}
            <nav className="flex flex-col gap-1 flex-1">
              {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all',
                      isActive
                        ? 'bg-orange-500/15 text-orange-400'
                        : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-100'
                    )
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {label}
                </NavLink>
              ))}
            </nav>
            <button
              type="button"
              onClick={signOut}
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800/60 hover:text-red-400"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              Sign Out
            </button>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 lg:pl-60">
        <div className="pt-14 lg:pt-0 min-h-screen">
          <div className="mx-auto max-w-4xl px-4 py-6 lg:px-8 lg:py-8">
            <Outlet />
          </div>
        </div>
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 flex border-t border-zinc-800/80 bg-[#0d0d11]">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn(
                'flex flex-1 flex-col items-center gap-1 py-3 text-[10px] font-medium transition-colors',
                isActive ? 'text-orange-400' : 'text-zinc-500 hover:text-zinc-300'
              )
            }
          >
            <Icon className="h-5 w-5" />
            {label.replace('My ', '')}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
