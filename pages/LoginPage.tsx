import React, { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Flame, Lock, Mail, AlertCircle, Send } from 'lucide-react';
import { toast } from 'sonner';
import { usePlayerAuth } from '@/contexts/PlayerAuthContext';
import { isSupabaseConfigured } from '@/lib/supabase';
import { Button, Card, CardContent, Input, Label } from '@/components/ui/primitives';

type LoginMode = 'admin' | 'player';

export function LoginPage() {
  const { user, role, signInWithPassword, signInWithMagicLink } = usePlayerAuth();
  const [mode, setMode] = useState<LoginMode>('admin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [magicLinkSent, setMagicLinkSent] = useState(false);

  if (user && role === 'admin') return <Navigate to="/" replace />;
  if (user && role === 'player') return <Navigate to="/player/dashboard" replace />;

  async function handleAdminSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password.trim()) return;
    setSubmitting(true);
    const { error } = await signInWithPassword(email.trim(), password);
    if (error) {
      toast.error(error);
    }
    setSubmitting(false);
  }

  async function handleMagicLinkSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    const { error } = await signInWithMagicLink(email.trim());
    if (error) {
      toast.error(error);
    } else {
      setMagicLinkSent(true);
    }
    setSubmitting(false);
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090b] p-4">
        <Card className="w-full max-w-sm">
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              Supabase environment variables are not configured.
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#09090b] p-4">
      <div className="w-full max-w-sm space-y-6">
        {/* Logo */}
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-red-600 to-orange-500 shadow-lg shadow-orange-950/50">
            <Flame className="h-7 w-7 text-white" />
          </div>
          <h1 className="text-xl font-bold text-zinc-100">Free Fire MAX</h1>
          <p className="mt-1 text-xs text-zinc-400">Squad Earnings Manager</p>
        </div>

        {/* Mode Toggle */}
        <div className="flex rounded-xl border border-zinc-800 bg-zinc-900 p-1">
          <button
            type="button"
            onClick={() => { setMode('admin'); setMagicLinkSent(false); setEmail(''); setPassword(''); }}
            className={`flex-1 rounded-lg py-2 text-xs font-medium transition-all ${
              mode === 'admin'
                ? 'bg-zinc-800 text-zinc-100 shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Admin Login
          </button>
          <button
            type="button"
            onClick={() => { setMode('player'); setMagicLinkSent(false); setEmail(''); setPassword(''); }}
            className={`flex-1 rounded-lg py-2 text-xs font-medium transition-all ${
              mode === 'player'
                ? 'bg-zinc-800 text-zinc-100 shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Player Login
          </button>
        </div>

        <Card>
          <CardContent className="pt-5">
            {mode === 'admin' ? (
              <form onSubmit={handleAdminSubmit} className="space-y-4">
                <div>
                  <Label htmlFor="email">Email</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <Input
                      id="email"
                      type="email"
                      placeholder="admin@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="pl-9"
                      autoComplete="email"
                      required
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="password">Password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <Input
                      id="password"
                      type="password"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pl-9"
                      autoComplete="current-password"
                      required
                    />
                  </div>
                </div>
                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting ? 'Signing in...' : 'Sign In as Admin'}
                </Button>
              </form>
            ) : magicLinkSent ? (
              <div className="space-y-4 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15">
                  <Send className="h-6 w-6 text-emerald-400" />
                </div>
                <div>
                  <p className="text-sm font-medium text-zinc-100">Check your email</p>
                  <p className="mt-1 text-xs text-zinc-400">
                    We sent a magic link to <span className="text-zinc-200">{email}</span>.
                    Click it to sign in — no password needed.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => { setMagicLinkSent(false); setEmail(''); }}
                  className="text-xs text-orange-400 hover:text-orange-300"
                >
                  Use a different email
                </button>
              </div>
            ) : (
              <form onSubmit={handleMagicLinkSubmit} className="space-y-4">
                <p className="text-xs text-zinc-400">
                  Enter the email your squad admin used to invite you. We'll send you a login link.
                </p>
                <div>
                  <Label htmlFor="player-email">Your Email</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <Input
                      id="player-email"
                      type="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="pl-9"
                      autoComplete="email"
                      required
                    />
                  </div>
                </div>
                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting ? 'Sending...' : 'Send Magic Link'}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
