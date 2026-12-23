import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/contexts/AuthContext';
import { ProtectedRoute } from '@/components/layout/ProtectedRoute';
import { AppLayout } from '@/components/layout/AppLayout';
import { LoginPage } from '@/pages/LoginPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { AddEarningsPage } from '@/pages/AddEarningsPage';
import { EarningsHistoryPage } from '@/pages/EarningsHistoryPage';
import { PlayersPage } from '@/pages/PlayersPage';
import { DividendsPage } from '@/pages/DividendsPage';
import { StatisticsPage } from '@/pages/StatisticsPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { MatchAnalysisPage } from '@/pages/MatchAnalysisPage';
import { SettingsPage } from '@/pages/SettingsPage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Toaster
          theme="dark"
          position="top-right"
          richColors
          toastOptions={{
            style: {
              background: '#202631',
              border: '1px solid #394150',
              color: '#f4f4f5',
            },
          }}
        />
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/" element={<DashboardPage />} />
            <Route path="/add-earnings" element={<ProtectedRoute adminOnly><AddEarningsPage /></ProtectedRoute>} />
            <Route path="/earnings" element={<EarningsHistoryPage />} />
            <Route path="/players" element={<PlayersPage />} />
            <Route path="/dividends" element={<DividendsPage />} />
            <Route path="/match-analysis" element={<MatchAnalysisPage />} />
            <Route path="/statistics" element={<StatisticsPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/settings" element={<ProtectedRoute adminOnly><SettingsPage /></ProtectedRoute>} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
