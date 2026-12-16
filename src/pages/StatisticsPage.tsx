import { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { toast } from 'sonner';
import dayjs from 'dayjs';
import { fetchEarnings, fetchPlayerFinancialSummaries } from '@/services/api';
import { calculateCompletionPercent, formatPaiseToINR } from '@/lib/money';
import { getISTDayKey, IST_TIMEZONE } from '@/lib/datetime';
import type { Earning, PlayerFinancialSummary } from '@/types/database';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
} from '@/components/ui/primitives';

export function StatisticsPage() {
  const [earnings, setEarnings] = useState<Earning[]>([]);
  const [players, setPlayers] = useState<PlayerFinancialSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([fetchEarnings(), fetchPlayerFinancialSummaries()])
      .then(([e, p]) => {
        setEarnings(e);
        setPlayers(p);
      })
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, []);

  const stats = useMemo(() => {
    const totalPaise = earnings.reduce((s, e) => s + (e.team_net_paise ?? e.amount_paise), 0);

    const byDay = new Map<string, number>();
    const byMonth = new Map<string, number>();

    for (const e of earnings) {
      const dayKey = getISTDayKey(e.earned_at);
      const monthKey = dayKey.slice(0, 7);
      byDay.set(dayKey, (byDay.get(dayKey) ?? 0) + (e.team_net_paise ?? e.amount_paise));
      byMonth.set(monthKey, (byMonth.get(monthKey) ?? 0) + (e.team_net_paise ?? e.amount_paise));
    }

    const avgDailyPaise = byDay.size > 0 ? Math.floor(totalPaise / byDay.size) : 0;

    let bestDay = { key: '—', paise: 0 };
    for (const [k, v] of byDay.entries()) {
      if (v > bestDay.paise) bestDay = { key: k, paise: v };
    }

    let bestMonth = { key: '—', paise: 0 };
    for (const [k, v] of byMonth.entries()) {
      if (v > bestMonth.paise) bestMonth = { key: k, paise: v };
    }

    const totalEarnedDividends = players.reduce((s, p) => s + p.total_earned_paise, 0);
    const totalPaidDividends = players.reduce((s, p) => s + p.total_paid_paise, 0);
    const completionPct = calculateCompletionPercent(totalPaidDividends, totalEarnedDividends);

    const monthlySeries = Array.from(byMonth.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([m, p]) => ({
        month: dayjs.tz(`${m}-01`, 'YYYY-MM-DD', IST_TIMEZONE).format('MMM YYYY'),
        Earnings: p / 100,
      }));

    return {
      totalPaise,
      avgDailyPaise,
      activeDays: byDay.size,
      bestDay,
      bestMonth,
      totalTournaments: earnings.length,
      completionPct,
      monthlySeries,
    };
  }, [earnings, players]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-zinc-400">Total Squad Earnings</p>
            <p className="mt-2 font-mono text-2xl font-bold text-orange-400">
              {formatPaiseToINR(stats.totalPaise)}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              Across {stats.totalTournaments} recorded tournaments
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-zinc-400">Average Daily Earnings</p>
            <p className="mt-2 font-mono text-2xl font-bold text-zinc-100">
              {formatPaiseToINR(stats.avgDailyPaise)}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              Across {stats.activeDays} active tournament day(s)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-zinc-400">Payment Completion Rate</p>
            <p className="mt-2 font-mono text-2xl font-bold text-emerald-400">
              {stats.completionPct}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">Paid vs total generated dividends</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-zinc-400">Best Earning Day</p>
            <p className="mt-2 font-mono text-2xl font-bold text-zinc-100">
              {formatPaiseToINR(stats.bestDay.paise)}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              {stats.bestDay.key !== '—'
                ? dayjs.tz(stats.bestDay.key, 'YYYY-MM-DD', IST_TIMEZONE).format('DD MMM YYYY')
                : 'No data yet'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-zinc-400">Best Earning Month</p>
            <p className="mt-2 font-mono text-2xl font-bold text-zinc-100">
              {formatPaiseToINR(stats.bestMonth.paise)}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              {stats.bestMonth.key !== '—'
                ? dayjs
                    .tz(`${stats.bestMonth.key}-01`, 'YYYY-MM-DD', IST_TIMEZONE)
                    .format('MMMM YYYY')
                : 'No data yet'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-zinc-400">Total Tournaments Recorded</p>
            <p className="mt-2 font-mono text-2xl font-bold text-zinc-100">
              {stats.totalTournaments}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              Outside-session entries: {earnings.filter((e) => e.is_outside_session).length}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Monthly Earnings Chart */}
      <Card>
        <CardHeader>
          <CardTitle>Monthly Revenue Breakdown</CardTitle>
          <CardDescription>Total tournament earnings per month (INR)</CardDescription>
        </CardHeader>
        <CardContent className="h-72">
          {stats.monthlySeries.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-zinc-500">
              No monthly earnings data available yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272f" />
                <XAxis dataKey="month" stroke="#71717a" fontSize={11} />
                <YAxis stroke="#71717a" fontSize={11} tickFormatter={(v) => `₹${v}`} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#16161c',
                    borderColor: '#27272f',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                  formatter={(v: number) => [`₹${v.toFixed(2)}`, 'Earnings']}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Earnings" fill="#f97316" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* Player Leaderboard & Pending Breakdown */}
      <Card>
        <CardHeader>
          <CardTitle>Player-Wise Financial Breakdown</CardTitle>
          <CardDescription>Lifetime earned, paid, pending, and settlement progress</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 bg-[#0d0d11] text-zinc-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Player</th>
                  <th className="px-4 py-3 text-right font-medium">Tournaments</th>
                  <th className="px-4 py-3 text-right font-medium">Total Earned</th>
                  <th className="px-4 py-3 text-right font-medium">Total Paid</th>
                  <th className="px-4 py-3 text-right font-medium">Pending</th>
                  <th className="px-4 py-3 text-right font-medium">Completion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {players.map((p) => (
                  <tr key={p.player_id} className="hover:bg-zinc-900/40">
                    <td className="px-4 py-3 font-medium text-zinc-100">
                      {p.name}{' '}
                      {!p.is_active && (
                        <span className="text-[11px] text-zinc-500">(Inactive)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-zinc-300">
                      {p.tournaments_participated}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-zinc-200">
                      {formatPaiseToINR(p.total_earned_paise)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-400">
                      {formatPaiseToINR(p.total_paid_paise)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-amber-400">
                      {formatPaiseToINR(p.pending_paise)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-zinc-300">
                      {calculateCompletionPercent(p.total_paid_paise, p.total_earned_paise)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
