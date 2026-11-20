import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Flame, User, Gamepad2, Hash, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { usePlayerAuth } from '@/contexts/PlayerAuthContext';
import { Button, Card, CardContent, Input, Label, Textarea } from '@/components/ui/primitives';

export function PlayerSetupPage() {
  const { user, role, refreshPlayerProfile } = usePlayerAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [ign, setIgn] = useState('');
  const [uid, setUid] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    // If already set up, redirect to dashboard
    if (role === 'player') {
      navigate('/player/dashboard', { replace: true });
      return;
    }
    if (role === 'admin') {
      navigate('/', { replace: true });
      return;
    }
    if (!user) {
      navigate('/login', { replace: true });
      return;
    }
    setChecking(false);
  }, [role, user, navigate]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Display name is required');
      return;
    }
    setSaving(true);
    const { error } = await supabase.rpc('setup_player_profile', {
      p_name: name.trim(),
      p_free_fire_ign: ign.trim() || null,
      p_free_fire_uid: uid.trim() || null,
      p_notes: notes.trim() || null,
    });
    if (error) {
      toast.error(error.message);
      setSaving(false);
      return;
    }
    await refreshPlayerProfile();
    toast.success('Profile set up! Welcome to the squad.');
    navigate('/player/dashboard', { replace: true });
  }

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090b]">
        <div className="h-9 w-9 animate-spin rounded-full border-2 border-zinc-800 border-t-orange-500" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#09090b] p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-red-600 to-orange-500 shadow-lg shadow-orange-950/50">
            <Flame className="h-7 w-7 text-white" />
          </div>
          <h1 className="text-xl font-bold text-zinc-100">Set Up Your Profile</h1>
          <p className="mt-1 text-xs text-zinc-400">
            Fill in your details to access the squad portal
          </p>
        </div>

        <Card>
          <CardContent className="pt-5">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label htmlFor="name">Display Name *</Label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <Input
                    id="name"
                    placeholder="Your real name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="pl-9"
                    required
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="ign">Free Fire IGN</Label>
                <div className="relative">
                  <Gamepad2 className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <Input
                    id="ign"
                    placeholder="Your in-game name"
                    value={ign}
                    onChange={(e) => setIgn(e.target.value)}
                    className="pl-9"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="uid">Free Fire UID</Label>
                <div className="relative">
                  <Hash className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <Input
                    id="uid"
                    placeholder="Your UID number"
                    value={uid}
                    onChange={(e) => setUid(e.target.value)}
                    className="pl-9"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="notes">Notes (optional)</Label>
                <div className="relative">
                  <FileText className="absolute left-3 top-3 h-4 w-4 text-zinc-500" />
                  <Textarea
                    id="notes"
                    placeholder="Anything else..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="pl-9"
                  />
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={saving}>
                {saving ? 'Setting up...' : 'Complete Setup'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
