import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  isAuthorizedAdmin: boolean;
  isAuthorizedViewer: boolean;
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
  const [isAuthorizedViewer, setIsAuthorizedViewer] = useState(false);
  const [loading, setLoading] = useState(true);

  async function getRoles() {
    const admin = await supabase.rpc('is_authorized_admin');
    if (!admin.error && admin.data === true) return {admin: true, viewer: false};
    const viewer = await supabase.rpc('is_authorized_viewer');
    return {admin: false, viewer: !viewer.error && viewer.data === true};
  }

  useEffect(() => {
    let mounted = true;
    let generation = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      const version = ++generation;
      clearTimeout(timer);
      if (!mounted) return;
      setSession(next);
      setUser(next?.user ?? null);
      setIsAuthorizedAdmin(false);
      setIsAuthorizedViewer(false);
      setLoading(true);
      // Do not await Supabase requests inside its auth callback.
      timer = setTimeout(async () => {
        try {
          const roles = next ? await getRoles() : {admin:false,viewer:false};
          if (mounted && version === generation) {
            setIsAuthorizedAdmin(roles.admin);
            setIsAuthorizedViewer(roles.viewer);
          }
        } catch {
          if (mounted && version === generation) {
            setIsAuthorizedAdmin(false);
            setIsAuthorizedViewer(false);
          }
        } finally {
          if (mounted && version === generation) setLoading(false);
        }
      }, 0);
    });
    return () => { mounted = false; clearTimeout(timer); listener.subscription.unsubscribe(); };
  }, []);

  async function signIn(email: string, password: string) {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return {error:error.message};
    const roles = await getRoles();
    if (!roles.admin && !roles.viewer) {
      await supabase.auth.signOut();
      return {error:'Access denied: account is not authorized.'};
    }
    return {error:null};
  }

  async function signOut() {
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setIsAuthorizedAdmin(false);
    setIsAuthorizedViewer(false);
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
        isAuthorizedViewer,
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
