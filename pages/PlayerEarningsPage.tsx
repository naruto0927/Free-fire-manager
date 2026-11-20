import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatPaiseToINR } from '@/lib/money';
import { formatISTDate } from '@/lib/datetime';
import type { AllocationSummary } from '@/types/database';
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Skeleton,
} from '@/components/ui/primitives';
import { PaymentStatusBadge } from '@/components/shared/StatusBadge';
import { EmptyState } from '@/components/shared/EmptyState';

export function PlayerEarningsPage() {
  const [allocations, setAllocations] = useState<AllocationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    async function load() {
      const { data, error } = await supabase
        .from('v_allocation_summary')
        .select('*')
        .order('earned_at', { ascending: false });
      if (!error && data) setAllocations(data as AllocationSummary[]);
      setLoading(false);
    }
    load();
  }, []);

  const filtered = allocations.filter((a) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (a.tournament_name ?? '').toLowerCase().includes(q) ||
      (a.tournament_type ?? '').toLowerCase().includes(q)
    );
  });

  const totalEarned = allocations
    .filter((a) => a.earning_status === 'active')
    .reduce((s, a) => s + a.share_paise, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-zinc-100">My Earnings</h1>
        <p className="mt-1 text-sm text-zinc-400">
          All tournament entries —&nbsp;
          <span className="text-orange-400 font-medium">{formatPaiseToINR(totalEarned)} total</span>
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <CardTitle className="flex-1">Tournament History</CardTitle>
            <div className="relative w-48">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <Input
                placeholder="Search..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-8 pl-8 text-xs"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState title="No earnings found" description="No tournament entries match your search." />
          ) : (
            <div className="divide-y divide-zinc-800">
              {filtered.map((a) => (
                <div key={a.allocation_id} className="py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-zinc-100">
                          {a.tournament_name ?? 'Tournament'}
                        </p>
                        {a.tournament_type && (
                          <Badge variant="default" className="text-[10px]">{a.tournament_type}</Badge>
                        )}
                        {a.is_outside_session && (
                          <Badge variant="warning" className="text-[10px]">Outside Session</Badge>
                        )}
                        {a.earning_status !== 'active' && (
                          <Badge variant="danger" className="text-[10px]">
                            {a.earning_status.charAt(0).toUpperCase() + a.earning_status.slice(1)}
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-zinc-400">{formatISTDate(a.earned_at)}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-bold tabular-nums text-orange-400">
                        {formatPaiseToINR(a.share_paise)}
                      </p>
                      <div className="mt-1">
                        <PaymentStatusBadge status={a.payment_status} />
                      </div>
                    </div>
                  </div>
                  {a.pending_paise > 0 && a.earning_status === 'active' && (
                    <div className="mt-2 flex items-center gap-4 text-xs text-zinc-500">
                      <span>Paid: <span className="text-emerald-400">{formatPaiseToINR(a.paid_paise)}</span></span>
                      <span>Pending: <span className="text-amber-400">{formatPaiseToINR(a.pending_paise)}</span></span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
