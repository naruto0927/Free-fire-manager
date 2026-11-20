import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { formatPaiseToINR } from '@/lib/money';
import { formatISTDate, formatISTDateTime } from '@/lib/datetime';
import type { AllocationSummary, Payment } from '@/types/database';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Skeleton,
} from '@/components/ui/primitives';
import { PaymentStatusBadge } from '@/components/shared/StatusBadge';
import { EmptyState } from '@/components/shared/EmptyState';

export function PlayerDividendsPage() {
  const [allocations, setAllocations] = useState<AllocationSummary[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);

  const activeAllocs = allocations.filter((a) => a.earning_status === 'active');
  const totalEarned = activeAllocs.reduce((s, a) => s + a.share_paise, 0);
  const totalPaid = activeAllocs.reduce((s, a) => s + a.paid_paise, 0);
  const totalPending = activeAllocs.reduce((s, a) => s + a.pending_paise, 0);

  useEffect(() => {
    async function load() {
      const [allocRes, payRes] = await Promise.all([
        supabase
          .from('v_allocation_summary')
          .select('*')
          .eq('earning_status', 'active')
          .order('earned_at', { ascending: false }),
        supabase
          .from('payments')
          .select('*')
          .order('payment_date', { ascending: false }),
      ]);
      if (allocRes.data) setAllocations(allocRes.data as AllocationSummary[]);
      if (payRes.data) setPayments(payRes.data as Payment[]);
      setLoading(false);
    }
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-zinc-100">My Dividends</h1>
        <p className="mt-1 text-sm text-zinc-400">Your payment status across all tournaments</p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Total Earned', value: totalEarned, color: 'text-orange-400' },
          { label: 'Received', value: totalPaid, color: 'text-emerald-400' },
          { label: 'Pending', value: totalPending, color: 'text-amber-400' },
        ].map(({ label, value, color }) => (
          <Card key={label}>
            <CardContent className="pt-4 pb-4 text-center">
              {loading ? (
                <Skeleton className="h-10 w-full" />
              ) : (
                <>
                  <p className="text-[10px] text-zinc-400">{label}</p>
                  <p className={`mt-1 text-base font-bold tabular-nums ${color}`}>
                    {formatPaiseToINR(value)}
                  </p>
                </>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Pending Payments */}
      {!loading && activeAllocs.some((a) => a.pending_paise > 0) && (
        <Card>
          <CardHeader>
            <CardTitle>Pending Payments</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-zinc-800">
              {activeAllocs
                .filter((a) => a.pending_paise > 0)
                .map((a) => (
                  <div key={a.allocation_id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-zinc-100">
                        {a.tournament_name ?? 'Tournament'}
                      </p>
                      <p className="text-xs text-zinc-400">{formatISTDate(a.earned_at)}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-bold tabular-nums text-amber-400">
                        {formatPaiseToINR(a.pending_paise)}
                      </p>
                      <PaymentStatusBadge status={a.payment_status} />
                    </div>
                  </div>
                ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Payment History */}
      <Card>
        <CardHeader>
          <CardTitle>Payment History</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : payments.length === 0 ? (
            <EmptyState title="No payments yet" description="Your received payments will appear here." />
          ) : (
            <div className="divide-y divide-zinc-800">
              {payments.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-zinc-100">
                      {p.is_adjustment ? 'Adjustment' : 'Payment received'}
                    </p>
                    <p className="text-[10px] text-zinc-400">{formatISTDateTime(p.payment_date)}</p>
                    {p.payment_note && (
                      <p className="text-[10px] text-zinc-500 mt-0.5 truncate">{p.payment_note}</p>
                    )}
                  </div>
                  <p
                    className={`shrink-0 text-sm font-bold tabular-nums ${
                      p.amount_paise < 0 ? 'text-red-400' : 'text-emerald-400'
                    }`}
                  >
                    {formatPaiseToINR(p.amount_paise, true)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
