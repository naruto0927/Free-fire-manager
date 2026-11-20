import React, { useEffect, useState } from 'react';
import { Shield, KeyRound, Clock, Download, Info, ScrollText } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import {
  fetchAllocations,
  fetchAppSettings,
  fetchAuditLogs,
  fetchEarnings,
  fetchPayments,
  fetchPlayers,
  updateAppSettings,
} from '@/services/api';
import { exportFullJSONBackup } from '@/lib/reports';
import { formatISTDateTime, formatWindowLabel } from '@/lib/datetime';
import type { AppSettings, AuditLog } from '@/types/database';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
} from '@/components/ui/primitives';

export function SettingsPage() {
  const { user, updatePassword } = useAuth();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [startHour, setStartHour] = useState(12);
  const [endHour, setEndHour] = useState(24);
  const [savingWindow, setSavingWindow] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updatingPwd, setUpdatingPwd] = useState(false);

  const [exportingBackup, setExportingBackup] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  useEffect(() => {
    Promise.all([fetchAppSettings(), fetchAuditLogs(30)])
      .then(([s, logs]) => {
        setSettings(s);
        setStartHour(s.window_start_hour);
        setEndHour(s.window_end_hour);
        setAuditLogs(logs);
      })
      .catch((err) => toast.error(err.message));
  }, []);

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error('Password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match.');
      return;
    }
    setUpdatingPwd(true);
    const { error } = await updatePassword(newPassword);
    setUpdatingPwd(false);
    if (error) {
      toast.error(error);
    } else {
      toast.success('Administrator password updated.');
      setNewPassword('');
      setConfirmPassword('');
    }
  }

  async function handleSaveWindow(e: React.FormEvent) {
    e.preventDefault();
    if (endHour <= startHour) {
      toast.error('End hour must be later than start hour.');
      return;
    }
    setSavingWindow(true);
    try {
      const updated = await updateAppSettings({
        window_start_hour: startHour,
        window_end_hour: endHour,
      });
      setSettings(updated);
      toast.success('Daily operating window updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update settings');
    } finally {
      setSavingWindow(false);
    }
  }

  async function handleFullBackup() {
    setExportingBackup(true);
    try {
      const [players, earnings, allocations, payments, logs] = await Promise.all([
        fetchPlayers(),
        fetchEarnings({ includeInactive: true }),
        fetchAllocations({ includeReversed: true }),
        fetchPayments(),
        fetchAuditLogs(500),
      ]);
      exportFullJSONBackup({
        exported_at: new Date().toISOString(),
        app: 'Free Fire MAX – Squad Earnings Manager',
        currency: 'INR',
        timezone: 'Asia/Kolkata',
        settings,
        players,
        earnings,
        allocations,
        payments,
        audit_logs: logs,
      });
      toast.success('Full database JSON backup downloaded.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Backup export failed');
    } finally {
      setExportingBackup(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Administrator Profile & Password */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-orange-400" />
              <CardTitle>Administrator Profile & Security</CardTitle>
            </div>
            <CardDescription>Protected by Supabase Auth & PostgreSQL RLS</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="rounded-xl border border-zinc-800 bg-[#0d0d11] p-3.5 text-xs space-y-1">
              <p className="text-zinc-400">Signed in as</p>
              <p className="font-semibold text-zinc-100">{user?.email}</p>
              <p className="font-mono text-[11px] text-zinc-500">UID: {user?.id}</p>
            </div>

            <form onSubmit={handleChangePassword} className="space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                <KeyRound className="h-3.5 w-3.5 text-orange-400" />
                Change Password
              </div>
              <div>
                <Label>New Password</Label>
                <Input
                  type="password"
                  placeholder="Minimum 8 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <div>
                <Label>Confirm New Password</Label>
                <Input
                  type="password"
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
              <Button type="submit" size="sm" disabled={updatingPwd}>
                {updatingPwd ? 'Updating...' : 'Update Password'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Currency, Timezone & Daily Window Settings */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-orange-400" />
              <CardTitle>Financial & Operating Window</CardTitle>
            </div>
            <CardDescription>
              Standard tracking window defaults to 12:00 PM – 12:00 AM IST
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-zinc-800 bg-[#0d0d11] p-3">
                <p className="text-zinc-500">Currency</p>
                <p className="mt-1 font-semibold text-zinc-100">INR (₹) — Integer Paise</p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-[#0d0d11] p-3">
                <p className="text-zinc-500">Timezone</p>
                <p className="mt-1 font-semibold text-zinc-100">Asia/Kolkata (IST)</p>
              </div>
            </div>

            <form onSubmit={handleSaveWindow} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Session Start Hour (IST)</Label>
                  <Select
                    value={startHour}
                    onChange={(e) => setStartHour(Number(e.target.value))}
                  >
                    {Array.from({ length: 24 }).map((_, h) => (
                      <option key={h} value={h}>
                        {h === 0 ? '12:00 AM' : h === 12 ? '12:00 PM' : h < 12 ? `${h}:00 AM` : `${h - 12}:00 PM`}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Session End Hour (IST)</Label>
                  <Select value={endHour} onChange={(e) => setEndHour(Number(e.target.value))}>
                    {Array.from({ length: 24 }).map((_, i) => {
                      const h = i + 1;
                      return (
                        <option key={h} value={h}>
                          {h === 24 ? '12:00 AM (Midnight)' : h === 12 ? '12:00 PM' : h < 12 ? `${h}:00 AM` : `${h - 12}:00 PM`}
                        </option>
                      );
                    })}
                  </Select>
                </div>
              </div>
              <p className="text-[11px] text-zinc-400">
                Active window: <strong className="text-zinc-200">{formatWindowLabel(startHour, endHour)}</strong>
              </p>
              <Button type="submit" size="sm" variant="secondary" disabled={savingWindow}>
                {savingWindow ? 'Saving...' : 'Save Operating Window'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Data Export & App Info */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Download className="h-4 w-4 text-orange-400" />
              <CardTitle>Full Data Backup Export</CardTitle>
            </div>
            <CardDescription>
              Download a complete JSON snapshot of players, earnings, allocations, payments, and
              audit logs.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={handleFullBackup} disabled={exportingBackup}>
              <Download className="h-4 w-4" />
              {exportingBackup ? 'Preparing Backup...' : 'Download Complete JSON Backup'}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 text-orange-400" />
              <CardTitle>Application Information</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-1.5 text-xs text-zinc-400">
            <p>
              <strong className="text-zinc-200">Project:</strong> Free Fire MAX – Squad Earnings
              Manager v1.0.0
            </p>
            <p>
              <strong className="text-zinc-200">Division Method:</strong> Equal split with
              deterministic remainder paise allocation
            </p>
            <p>
              <strong className="text-zinc-200">Stack:</strong> React + Vite + Tailwind + Recharts +
              Supabase PostgreSQL + Vercel
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Recent Audit Logs */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ScrollText className="h-4 w-4 text-orange-400" />
            <CardTitle>Recent Audit Trail</CardTitle>
          </div>
          <CardDescription>Immutable log of financial mutations and roster changes</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="max-h-72 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-zinc-800 bg-[#0d0d11] text-zinc-400">
                <tr>
                  <th className="px-4 py-2.5">Timestamp (IST)</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Entity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-6 text-center text-zinc-500">
                      No audit logs recorded yet.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-zinc-300">
                        {formatISTDateTime(log.created_at)}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge variant="info">{log.action}</Badge>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-400">
                        {log.entity_type} {log.entity_id ? `• ${log.entity_id.slice(0, 8)}…` : ''}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
