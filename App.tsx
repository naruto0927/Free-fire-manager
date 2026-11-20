import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { PlayerAuthProvider, usePlayerAuth } from '@/contexts/PlayerAuthContext';
import { AppLayout } from '@/components/layout/AppLayout';
import { PlayerLayout } from '@/components/layout/PlayerLayout';
import { LoginPage } from '@/pages/LoginPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { AddEarningsPage } from '@/pages/AddEarningsPage';
import { EarningsHistoryPage } from '@/pages/EarningsHistoryPage';
import { PlayersPage } from '@/pages/PlayersPage';
import { DividendsPage } from '@/pages/DividendsPage';
import { StatisticsPage } from '@/pages/StatisticsPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { PlayerSetupPage } from '@/pages/PlayerSetupPage';
import { PlayerDashboardPage } from '@/pages/PlayerDashboardPage';
import { PlayerEarningsPage } from '@/pages/PlayerEarningsPage';
import { PlayerDividendsPage } from '@/pages/PlayerDividendsPage';

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, role, loading } = usePlayerAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090b]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-zinc-800 border-t-orange-500" />
          <p className="text-xs font-medium text-zinc-400">Verifying session...</p>
        </div>
      </div>
    );
  }
  if (!user || role !== 'admin') return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function PlayerRoute({ children }: { children: React.ReactNode }) {
  const { user, role, loading } = usePlayerAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090b]">
        <div className="h-9 w-9 animate-spin rounded-full border-2 border-zinc-800 border-t-orange-500" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (role === 'admin') return <Navigate to="/" replace />;
  if (role === 'player') return <>{children}</>;
  // Logged in but no role yet — could be a fresh magic link, send to setup
  return <Navigate to="/player/setup" replace />;
}

function RootRedirect() {
  const { role, loading } = usePlayerAuth();
  if (loading) return null;
  if (role === 'player') return <Navigate to="/player/dashboard" replace />;
  return <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <PlayerAuthProvider>
      <BrowserRouter>
        <Toaster
          theme="dark"
          position="top-right"
          richColors
          toastOptions={{
            style: {
              background: '#16161c',
              border: '1px solid #27272f',
              color: '#f4f4f5',
            },
          }}
        />
        <Routes>
          {/* Public */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/player/setup" element={<PlayerSetupPage />} />

          {/* Admin routes */}
          <Route
            element={
              <AdminRoute>
                <AppLayout />
              </AdminRoute>
            }
          >
            <Route path="/" element={<DashboardPage />} />
            <Route path="/add-earnings" element={<AddEarningsPage />} />
            <Route path="/earnings" element={<EarningsHistoryPage />} />
            <Route path="/players" element={<PlayersPage />} />
            <Route path="/dividends" element={<DividendsPage />} />
            <Route path="/statistics" element={<StatisticsPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>

          {/* Player routes */}
          <Route
            element={
              <PlayerRoute>
                <PlayerLayout />
              </PlayerRoute>
            }
          >
            <Route path="/player/dashboard" element={<PlayerDashboardPage />} />
            <Route path="/player/earnings" element={<PlayerEarningsPage />} />
            <Route path="/player/dividends" element={<PlayerDividendsPage />} />
          </Route>

          {/* Fallback */}
          <Route path="*" element={<RootRedirect />} />
        </Routes>
      </BrowserRouter>
    </PlayerAuthProvider>
  );
}
