// AuthContext.tsx — re-exports from PlayerAuthContext so existing admin pages work unchanged.
// All admin pages that import useAuth() / AuthProvider continue to work.
import { usePlayerAuth, PlayerAuthProvider } from '@/contexts/PlayerAuthContext';
import type { Session, User } from '@supabase/supabase-js';

export { PlayerAuthProvider as AuthProvider };

// Shim: map usePlayerAuth to the shape existing admin components expect
export function useAuth() {
  const ctx = usePlayerAuth();

  async function updatePassword(newPassword: string): Promise<{ error: string | null }> {
    const { supabase } = await import('@/lib/supabase');
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    return { error: error ? error.message : null };
  }

  return {
    user: ctx.user as User | null,
    session: ctx.session as Session | null,
    isAuthorizedAdmin: ctx.role === 'admin',
    loading: ctx.loading,
    signIn: ctx.signInWithPassword,
    signOut: ctx.signOut,
    updatePassword,
  };
}
