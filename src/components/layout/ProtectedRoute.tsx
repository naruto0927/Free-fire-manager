import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';

export function ProtectedRoute({ children, adminOnly = false }: { children: React.ReactNode; adminOnly?: boolean }) {
  const { user, isAuthorizedAdmin, isAuthorizedViewer, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090b]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-zinc-800 border-t-orange-500" />
          <p className="text-xs font-medium text-zinc-400">Verifying account session...</p>
        </div>
      </div>
    );
  }

  if (!user || (!isAuthorizedAdmin && !isAuthorizedViewer)) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (adminOnly && !isAuthorizedAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}
