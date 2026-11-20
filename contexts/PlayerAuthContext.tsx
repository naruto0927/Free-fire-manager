import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

export type UserRole = 'admin' | 'player' | 'none';

interface PlayerProfile {
  id: string;
  name: string;
  free_fire_ign: string | null;
  free_fire_uid: string | null;
  notes: string | null;
  is_active: boolean;
  portal_status: string;
  invited_email: string | null;
  auth_user_id: string;
  created_at: string;
  updated_at: string;
}

interface PlayerAuthContextValue {
  user: User | null;
  session: Session | null;
  role: UserRole;
  playerProfile: PlayerProfile | null;
  loading: boolean;
  signInWithMagicLink: (email: string) => Promise<{ error: string | null }>;
  signInWithPassword: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshPlayerProfile: () => Promise<void>;
}

const PlayerAuthContext = createContext<PlayerAuthContextValue | undefined>(undefined);

export function PlayerAuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<UserRole>('none');
  const [playerProfile, setPlayerProfile] = useState<PlayerProfile | null>(null);
  const [loading, setLoading] = useState(true);

  async function detectRole(currentUser: User | null): Promise<UserRole> {
    if (!currentUser) return 'none';

    // Check admin first
    const { data: isAdmin } = await supabase.rpc('is_authorized_admin');
    if (isAdmin) return 'admin';

    // Check player
    const { data: profile } = await supabase.rpc('get_my_player_profile');
    if (profile) {
      setPlayerProfile(profile as PlayerProfile);
      return 'player';
    }

    return 'none';
  }

  async function refreshPlayerProfile() {
    const { data } = await supabase.rpc('get_my_player_profile');
    if (data) setPlayerProfile(data as PlayerProfile);
  }

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      const detectedRole = await detectRole(data.session?.user ?? null);
      if (mounted) {
        setRole(detectedRole);
        setLoading(false);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
      if (!mounted) return;
      setSession(newSession);
      setUser(newSession?.user ?? null);
      setPlayerProfile(null);
      const detectedRole = await detectRole(newSession?.user ?? null);
      if (mounted) {
        setRole(detectedRole);
        setLoading(false);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function signInWithMagicLink(email: string) {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: `${window.location.origin}/player/setup`,
      },
    });
    return { error: error ? error.message : null };
  }

  async function signInWithPassword(email: string, password: string) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: error.message };

    const { data: isAdmin } = await supabase.rpc('is_authorized_admin');
    if (!isAdmin) {
      await supabase.auth.signOut();
      return { error: 'Access denied: not an authorized administrator.' };
    }

    setSession(data.session);
    setUser(data.user);
    setRole('admin');
    return { error: null };
  }

  async function signOut() {
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setRole('none');
    setPlayerProfile(null);
  }

  return (
    <PlayerAuthContext.Provider
      value={{
        user,
        session,
        role,
        playerProfile,
        loading,
        signInWithMagicLink,
        signInWithPassword,
        signOut,
        refreshPlayerProfile,
      }}
    >
      {children}
    </PlayerAuthContext.Provider>
  );
}

export function usePlayerAuth(): PlayerAuthContextValue {
  const ctx = useContext(PlayerAuthContext);
  if (!ctx) throw new Error('usePlayerAuth must be used inside PlayerAuthProvider');
  return ctx;
}
