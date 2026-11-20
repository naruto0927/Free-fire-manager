import { useEffect, useState } from 'react';
import { IndianRupee, Trophy, Wallet, Clock } from 'lucide-react';
import { usePlayerAuth } from '@/contexts/PlayerAuthContext';
import { supabase } from '@/lib/supabase';
import { formatPaiseToINR } from '@/lib/money';
import { formatISTDate } from '@/lib/datetime';
import type { AllocationSummary } from '@/types/database';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Skeleton,
} from '@/components/ui/primitives';
import { PaymentStatusBadge } from '@/components/shared/StatusBadge';
import { EmptyState } from '@/components/shared/EmptyState';

export function PlayerDashboardPage() {
  const { playerProfile } = usePlayerAuth();
  const [allocations, setAllocations] = useState<AllocationSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const totalEarned = allocations.reduce((s, a) => s + a.share_paise, 0);
  const totalPaid = allocations.reduce((s, a) => s + a.paid_paise, 0);
  const totalPending = allocations.reduce((s, a) => s + a.pending_paise, 0);
  const recent = allocations.slice(0, 5);

  useEffect(() => {
    async function load() {
      const { data, error } = await supabase
        .from('v_allocation_summary')
        .select('*')
        .eq('earning_status', 'active')
        .order('earned_at', { ascending: false });
      if (!error && data) setAllocations(data as AllocationSummary[]);
      setLoading(false);
    }
    load();
  }, []);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-zinc-100">
          Welcome back, {playerProfile?.name ?? 'Player'} 👋
        </h1>
        {playerProfile?.free_fire_ign && (
          <p className="mt-1 text-sm text-zinc-400">IGN: {playerProfile.free_fire_ign}</p>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Total Earned', value: totalEarned, icon: Trophy, color: 'text-orange-400' },
          { label: 'Total Paid', value: totalPaid, icon: Wallet, color: 'text-emerald-400' },
          { label: 'Pending', value: totalPending, icon: Clock, color: 'text-amber-400' },
          { label: 'Tournaments', value: null, count: allocations.length, icon: IndianRupee, color: 'text-blue-400' },
        ].map(({ label, value, count, icon: Icon, color }) => (
          <Card key={label}>
            <CardContent className="pt-4 pb-4">
              {loading ? (
                <Skeleton className="h-12 w-full" />
              ) : (
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-zinc-400">{label}</p>
                    <p className={`mt-1 text-lg font-bold tabular-nums ${color}`}>
                      {value !== null ? formatPaiseToINR(value) : count}
                    </p>
                  </div>
                  <Icon className={`h-5 w-5 shrink-0 ${color} opacity-60`} />
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Recent Activity */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Tournament Earnings</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : recent.length === 0 ? (
            <EmptyState
              title="No earnings yet"
              description="Your tournament earnings will appear here once the admin records them."
            />
          ) : (
            <div className="divide-y divide-zinc-800">
              {recent.map((a) => (
                <div key={a.allocation_id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-zinc-100">
                      {a.tournament_name ?? 'Tournament'}
                    </p>
                    <p className="text-xs text-zinc-400">{formatISTDate(a.earned_at)}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <div className="text-right">
                      <p className="text-sm font-semibold tabular-nums text-orange-400">
                        {formatPaiseToINR(a.share_paise)}
                      </p>
                      <p className="text-[10px] text-zinc-500">
                        {formatPaiseToINR(a.pending_paise)} pending
                      </p>
                    </div>
                    <PaymentStatusBadge status={a.payment_status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
