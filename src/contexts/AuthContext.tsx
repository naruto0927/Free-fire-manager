import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  isAuthorizedAdmin: boolean;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isAuthorizedAdmin, setIsAuthorizedAdmin] = useState(false);
  const [loading, setLoading] = useState(true);

  async function verifyAdminStatus(currentUser: User | null) {
    if (!currentUser) {
      setIsAuthorizedAdmin(false);
      return;
    }
    const { data, error } = await supabase.rpc('is_authorized_admin');
    if (error) {
      console.error('Admin verification failed:', error.message);
      setIsAuthorizedAdmin(false);
      return;
    }
    setIsAuthorizedAdmin(Boolean(data));
  }

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      await verifyAdminStatus(data.session?.user ?? null);
      if (mounted) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
      if (!mounted) return;
      setSession(newSession);
      setUser(newSession?.user ?? null);
      await verifyAdminStatus(newSession?.user ?? null);
      if (mounted) setLoading(false);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function signIn(email: string, password: string) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      return { error: error.message };
    }
    const { data: adminOk, error: adminErr } = await supabase.rpc('is_authorized_admin');
    if (adminErr || !adminOk) {
      await supabase.auth.signOut();
      return {
        error:
          'Access denied: this account is not registered in the authorized admin_users table.',
      };
    }
    setSession(data.session);
    setUser(data.user);
    setIsAuthorizedAdmin(true);
    return { error: null };
  }

  async function signOut() {
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setIsAuthorizedAdmin(false);
  }

  async function updatePassword(newPassword: string) {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    return { error: error ? error.message : null };
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        isAuthorizedAdmin,
        loading,
        signIn,
        signOut,
        updatePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
