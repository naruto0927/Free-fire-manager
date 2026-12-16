import { useAuth } from '@/contexts/AuthContext';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  IndianRupee,
  Calendar,
  TrendingUp,
  Wallet,
  CheckCircle2,
  Clock,
  Users,
  Trophy,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { toast } from 'sonner';
import dayjs from 'dayjs';
import {
  fetchAllocations,
  fetchEarnings,
  fetchPlayerFinancialSummaries,
} from '@/services/api';
import { formatPaiseToINR } from '@/lib/money';
import {
  formatISTDate,
  formatISTTime,
  getDateRangeBounds,
  getISTDayKey,
  IST_TIMEZONE,
  nowIST,
} from '@/lib/datetime';
import type {
  AllocationSummary,
  DateRangePreset,
  Earning,
  PlayerFinancialSummary,
} from '@/types/database';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Skeleton,
} from '@/components/ui/primitives';
import { EmptyState } from '@/components/shared/EmptyState';

const PRESETS: { id: DateRangePreset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'last_7_days', label: 'Last 7 Days' },
  { id: 'last_30_days', label: 'Last 30 Days' },
  { id: 'this_month', label: 'This Month' },
  { id: 'previous_month', label: 'Prev Month' },
  { id: 'custom', label: 'Custom' },
];

export function DashboardPage() {
  const { isAuthorizedAdmin } = useAuth();
  const [preset, setPreset] = useState<DateRangePreset>('last_30_days');
  const [customStart, setCustomStart] = useState(() => nowIST().subtract(29, 'day').format('YYYY-MM-DD'));
  const [customEnd, setCustomEnd] = useState(() => nowIST().format('YYYY-MM-DD'));
  const [selectedDayKey, setSelectedDayKey] = useState(() => nowIST().format('YYYY-MM-DD'));
  const [trendMode, setTrendMode] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const [allEarnings, setAllEarnings] = useState<Earning[]>([]);
  const [allAllocations, setAllAllocations] = useState<AllocationSummary[]>([]);
  const [players, setPlayers] = useState<PlayerFinancialSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const [eData, aData, pData] = await Promise.all([
          fetchEarnings(),
          fetchAllocations(),
          fetchPlayerFinancialSummaries(),
        ]);
        if (!active) return;
        setAllEarnings(eData);
        setAllAllocations(aData);
        setPlayers(pData);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to load dashboard data');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const rangeBounds = useMemo(
    () => getDateRangeBounds(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  // Filtered records for selected dashboard date range
  const filteredEarnings = useMemo(() => {
    const startMs = new Date(rangeBounds.startISO).getTime();
    const endMs = new Date(rangeBounds.endISO).getTime();
    return allEarnings.filter((e) => {
      const t = new Date(e.earned_at).getTime();
      return t >= startMs && t <= endMs;
    });
  }, [allEarnings, rangeBounds]);

  const filteredAllocations = useMemo(() => {
    const startMs = new Date(rangeBounds.startISO).getTime();
    const endMs = new Date(rangeBounds.endISO).getTime();
    return allAllocations.filter((a) => {
      const t = new Date(a.earned_at).getTime();
      return t >= startMs && t <= endMs;
    });
  }, [allAllocations, rangeBounds]);

  // Core 8 Summary Metrics
  const metrics = useMemo(() => {
    const now = nowIST();
    const todayKey = now.format('YYYY-MM-DD');
    const weekStartMs = now.startOf('week').valueOf();
    const monthKey = now.format('YYYY-MM');

    const lifetimePaise = allEarnings.reduce((s, e) => s + (e.team_net_paise ?? e.amount_paise), 0);
    const todayPaise = allEarnings
      .filter((e) => getISTDayKey(e.earned_at) === todayKey)
      .reduce((s, e) => s + (e.team_net_paise ?? e.amount_paise), 0);
    const weekPaise = allEarnings
      .filter((e) => new Date(e.earned_at).getTime() >= weekStartMs)
      .reduce((s, e) => s + (e.team_net_paise ?? e.amount_paise), 0);
    const monthlyRecords = allEarnings.filter((e) => getISTDayKey(e.earned_at).startsWith(monthKey));
    const monthPaise = monthlyRecords.reduce((s, e) => s + (e.team_net_paise ?? e.amount_paise), 0);
    const monthlyPositiveNet = monthlyRecords.reduce((s, e) => s + Math.max(0, e.team_net_paise ?? e.amount_paise), 0);
    const monthlyDefeatFees = monthlyRecords.filter(e => e.tournament_result === 'lost')
      .reduce((s, e) => s + Math.max(0, -(e.team_net_paise ?? e.amount_paise)), 0);
    const monthlyOtherLosses = monthlyPositiveNet - monthPaise - monthlyDefeatFees;

    // Filtered dividend totals (respond to selected range)
    const dividendsGenerated = filteredAllocations.reduce((s, a) => s + a.share_paise, 0);
    const dividendsPaid = filteredAllocations.reduce((s, a) => s + a.paid_paise, 0);
    const dividendsPending = filteredAllocations.reduce((s, a) => s + a.pending_paise, 0);
    const activePlayersCount = players.filter((p) => p.is_active).length;

    return {
      lifetimePaise,
      todayPaise,
      weekPaise,
      monthPaise,
      monthlyPositiveNet,
      monthlyDefeatFees,
      monthlyOtherLosses,
      dividendsGenerated,
      dividendsPaid,
      dividendsPending,
      activePlayersCount,
    };
  }, [allEarnings, filteredAllocations, players]);

  // Daily Dashboard (with Prev/Next Day Navigation)
  const dailyDashboard = useMemo(() => {
    const dayEarnings = allEarnings.filter((e) => getISTDayKey(e.earned_at) === selectedDayKey);
    const dayAllocations = allAllocations.filter(
      (a) => getISTDayKey(a.earned_at) === selectedDayKey
    );

    const totalPaise = dayEarnings.reduce((s, e) => s + (e.team_net_paise ?? e.amount_paise), 0);
    const paidPaise = dayAllocations.reduce((s, a) => s + a.paid_paise, 0);
    const pendingPaise = dayAllocations.reduce((s, a) => s + a.pending_paise, 0);
    const highestEntry = dayEarnings.reduce(
      (max, e) => ((e.team_net_paise ?? e.amount_paise) > max ? (e.team_net_paise ?? e.amount_paise) : max),
      0
    );

    // Per-player share summary for the selected day
    const playerShareMap = new Map<string, number>();
    for (const a of dayAllocations) {
      playerShareMap.set(a.player_id, (playerShareMap.get(a.player_id) ?? 0) + a.share_paise);
    }
    const avgPerPlayerPaise =
      playerShareMap.size > 0
        ? Math.floor(
            Array.from(playerShareMap.values()).reduce((s, v) => s + v, 0) / playerShareMap.size
          )
        : 0;

    return {
      dayEarnings,
      totalPaise,
      entriesCount: dayEarnings.length,
      avgPerPlayerPaise,
      paidPaise,
      pendingPaise,
      highestEntry,
    };
  }, [allEarnings, allAllocations, selectedDayKey]);

  // Chart Data: Daily / Weekly / Monthly Earnings Trend
  const trendChartData = useMemo(() => {
    const bucket = new Map<string, number>();
    for (const e of filteredEarnings) {
      const ist = dayjs(e.earned_at).tz(IST_TIMEZONE);
      let key: string;
      if (trendMode === 'daily') {
        key = ist.format('YYYY-MM-DD');
      } else if (trendMode === 'weekly') {
        key = `Wk ${ist.startOf('week').format('DD MMM')}`;
      } else {
        key = ist.format('MMM YYYY');
      }
      bucket.set(key, (bucket.get(key) ?? 0) + (e.team_net_paise ?? e.amount_paise));
    }

    return Array.from(bucket.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([label, paise]) => ({
        label: trendMode === 'daily' ? dayjs(label).format('DD MMM') : label,
        rupees: Math.round(paise) / 100,
        paise,
      }));
  }, [filteredEarnings, trendMode]);

  // Chart Data: Player-Wise Earnings Comparison (in selected range)
  const playerChartData = useMemo(() => {
    const map = new Map<string, { name: string; earned: number; paid: number; pending: number }>();
    for (const a of filteredAllocations) {
      const cur = map.get(a.player_id) ?? {
        name: a.current_player_name || a.player_name_snapshot,
        earned: 0,
        paid: 0,
        pending: 0,
      };
      cur.earned += a.share_paise;
      cur.paid += a.paid_paise;
      cur.pending += a.pending_paise;
      map.set(a.player_id, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => b.earned - a.earned)
      .map((p) => ({
        name: p.name,
        Earned: p.earned / 100,
        Paid: p.paid / 100,
        Pending: p.pending / 100,
      }));
  }, [filteredAllocations]);

  // Chart Data: Paid vs Pending Pie
  const paidVsPendingData = useMemo(
    () => [
      { name: 'Paid Dividends', value: metrics.dividendsPaid / 100, color: '#22c55e' },
      { name: 'Pending Dividends', value: Math.max(0, metrics.dividendsPending) / 100, color: '#f59e0b' },
    ],
    [metrics.dividendsPaid, metrics.dividendsPending]
  );

  function shiftSelectedDay(deltaDays: number) {
    const next = dayjs
      .tz(selectedDayKey, 'YYYY-MM-DD', IST_TIMEZONE)
      .add(deltaDays, 'day')
      .format('YYYY-MM-DD');
    setSelectedDayKey(next);
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Skeleton className="h-80 w-full" />
          <Skeleton className="h-80 w-full" />
        </div>
      </div>
    );
  }

  const summaryCards = [
    {
      title: 'Total Lifetime Earnings',
      value: formatPaiseToINR(metrics.lifetimePaise),
      sub: `${allEarnings.length} active tournaments`,
      icon: Trophy,
      accent: 'text-orange-400 bg-orange-500/10',
    },
    {
      title: "Today's Earnings",
      value: formatPaiseToINR(metrics.todayPaise),
      sub: `${nowIST().format('DD MMM YYYY')} (IST)`,
      icon: IndianRupee,
      accent: 'text-red-400 bg-red-500/10',
    },
    {
      title: "This Week's Earnings",
      value: formatPaiseToINR(metrics.weekPaise),
      sub: 'Current calendar week',
      icon: TrendingUp,
      accent: 'text-orange-400 bg-orange-500/10',
    },
    {
      title: "Monthly team net",
      value: formatPaiseToINR(metrics.monthPaise),
      sub: nowIST().format('MMMM YYYY'),
      icon: Calendar,
      accent: 'text-amber-400 bg-amber-500/10',
    },
    {
      title: 'Player dividends generated',
      value: formatPaiseToINR(metrics.dividendsGenerated),
      sub: `Filter: ${rangeBounds.label}`,
      icon: Wallet,
      accent: 'text-zinc-200 bg-zinc-800',
    },
    {
      title: 'Dividends Paid',
      value: formatPaiseToINR(metrics.dividendsPaid),
      sub: `Filter: ${rangeBounds.label}`,
      icon: CheckCircle2,
      accent: 'text-emerald-400 bg-emerald-500/10',
    },
    {
      title: 'Pending Dividends',
      value: formatPaiseToINR(metrics.dividendsPending),
      sub: `Filter: ${rangeBounds.label}`,
      icon: Clock,
      accent: 'text-amber-400 bg-amber-500/10',
    },
    {
      title: 'Active Squad Players',
      value: String(metrics.activePlayersCount),
      sub: `${players.length} total on roster`,
      icon: Users,
      accent: 'text-orange-400 bg-orange-500/10',
    },
  ];

  return (
    <div className="space-y-6">
      <section className="arena-hero rounded-3xl p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><p className="text-xs font-bold uppercase tracking-[0.22em] text-amber-400">Squad headquarters</p><h2 className="mt-2 break-words text-lg sm:text-2xl font-bold tracking-tight sm:text-3xl">Tournament overview</h2><p className="mt-1 text-sm text-zinc-400">{nowIST().format('dddd, DD MMM YYYY')} · IST</p></div>
          {isAuthorizedAdmin && <Link to="/add-earnings"><Button><Trophy className="h-4 w-4" /> New tournament</Button></Link>}
        </div>
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div><p className="text-xs text-zinc-400">Monthly team net</p><p className="mt-1 break-words text-2xl font-bold tabular-nums text-amber-300">{formatPaiseToINR(metrics.monthPaise)}</p></div>
          <div><p className="text-xs text-zinc-400">Active players</p><p className="mt-1 text-2xl font-bold">{metrics.activePlayersCount}</p></div>
          <div><p className="text-xs text-zinc-400">Lifetime net</p><p className="mt-1 break-words text-2xl font-bold tabular-nums">{formatPaiseToINR(metrics.lifetimePaise)}</p></div>
        </div>
        <div className="mt-5 space-y-2 rounded-lg border border-slate-600/60 bg-slate-950/40 p-4 text-sm" aria-label="Monthly team earnings breakdown">
          <p className="mb-3 text-xs font-bold uppercase tracking-wider text-zinc-400">{nowIST().format('MMMM YYYY')} · Team earnings breakdown (IST)</p>
          <div className="flex items-center justify-between gap-3"><span className="text-zinc-300">Positive tournament net</span><span className="font-semibold tabular-nums">{formatPaiseToINR(metrics.monthlyPositiveNet)}</span></div>
          <div className="flex items-center justify-between gap-3"><span className="text-zinc-300">Defeat entry fees</span><span className="font-semibold tabular-nums text-red-400">{formatPaiseToINR(-metrics.monthlyDefeatFees)}</span></div>
          {metrics.monthlyOtherLosses > 0 && <div className="flex items-center justify-between gap-3"><span className="text-zinc-300">Other tournament losses</span><span className="font-semibold tabular-nums text-red-400">{formatPaiseToINR(-metrics.monthlyOtherLosses)}</span></div>}
          <div className="flex items-center justify-between gap-3 border-t border-slate-600/60 pt-2"><span className="font-bold">Team net after losses</span><span className={`font-bold tabular-nums ${metrics.monthPaise < 0 ? 'text-red-400' : 'text-emerald-400'}`}>{formatPaiseToINR(metrics.monthPaise)}</span></div>
          <p className="text-xs text-zinc-400">Defeat fees reduce player pending balances; past payments remain unchanged.</p>
        </div>
      </section>
      {/* Global Date Filter Bar */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPreset(p.id)}
                className={`rounded-lg px-3 py-2.5 text-xs font-medium transition ${
                  preset === p.id
                    ? 'bg-orange-500 text-white shadow-sm'
                    : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-8 w-36 text-xs"
              />
              <span className="text-xs text-zinc-500">to</span>
              <Input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-8 w-36 text-xs"
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* 8 Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.title} className="transition hover:border-zinc-700">
              <CardContent className="p-3 sm:p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-zinc-400">{card.title}</p>
                    <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-zinc-100">
                      {card.value}
                    </p>
                    <p className="mt-1 text-[11px] text-zinc-500">{card.sub}</p>
                  </div>
                  <div className={`rounded-xl p-2.5 ${card.accent}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Daily Session Dashboard (12:00 PM – 12:00 AM IST) with Prev / Next Day Navigation */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Daily Session Overview</CardTitle>
            <CardDescription>
              Operating window: 12:00 PM – 12:00 AM IST • Calendar Day:{' '}
              <span className="font-medium text-zinc-200">
                {dayjs.tz(selectedDayKey, 'YYYY-MM-DD', IST_TIMEZONE).format('dddd, DD MMM YYYY')}
              </span>
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => shiftSelectedDay(-1)}>
              <ChevronLeft className="h-4 w-4" />
              Prev Day
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSelectedDayKey(nowIST().format('YYYY-MM-DD'))}
            >
              Today
            </Button>
            <Button variant="outline" size="sm" onClick={() => shiftSelectedDay(1)}>
              Next Day
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border border-zinc-800 bg-[#0d0d11] p-3">
              <p className="text-[11px] text-zinc-400">Day Total</p>
              <p className="mt-1 text-base font-bold tabular-nums text-orange-400">
                {formatPaiseToINR(dailyDashboard.totalPaise)}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-[#0d0d11] p-3">
              <p className="text-[11px] text-zinc-400">Entries</p>
              <p className="mt-1 text-base font-bold tabular-nums text-zinc-100">
                {dailyDashboard.entriesCount}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-[#0d0d11] p-3">
              <p className="text-[11px] text-zinc-400">Share / Player</p>
              <p className="mt-1 text-base font-bold tabular-nums text-zinc-100">
                {formatPaiseToINR(dailyDashboard.avgPerPlayerPaise)}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-[#0d0d11] p-3">
              <p className="text-[11px] text-zinc-400">Paid Dividends</p>
              <p className="mt-1 text-base font-bold tabular-nums text-emerald-400">
                {formatPaiseToINR(dailyDashboard.paidPaise)}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-[#0d0d11] p-3">
              <p className="text-[11px] text-zinc-400">Pending Dividends</p>
              <p className="mt-1 text-base font-bold tabular-nums text-amber-400">
                {formatPaiseToINR(dailyDashboard.pendingPaise)}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-[#0d0d11] p-3">
              <p className="text-[11px] text-zinc-400">Highest Entry</p>
              <p className="mt-1 text-base font-bold tabular-nums text-zinc-100">
                {formatPaiseToINR(dailyDashboard.highestEntry)}
              </p>
            </div>
          </div>

          {dailyDashboard.dayEarnings.length === 0 ? (
            <EmptyState
              title="No earnings recorded for this day"
              description="Record a tournament earning or navigate to another date."
              action={isAuthorizedAdmin ? <Link to="/add-earnings">
                  <Button size="sm">New tournament</Button>
                </Link> : undefined}
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-zinc-800">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 bg-[#0d0d11] text-zinc-400">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Time (IST)</th>
                    <th className="px-4 py-2.5 font-medium">Tournament</th>
                    <th className="px-4 py-2.5 font-medium">Session Window</th>
                    <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/80">
                  {dailyDashboard.dayEarnings.map((entry) => (
                    <tr key={entry.id} className="hover:bg-zinc-900/50">
                      <td className="px-4 py-2.5 tabular-nums text-zinc-300">
                        {formatISTTime(entry.earned_at)}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-zinc-100">
                        {entry.tournament_name || 'Tournament Earning'}
                        {entry.tournament_type && (
                          <span className="ml-2 text-[11px] text-zinc-500">
                            ({entry.tournament_type})
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        {entry.is_outside_session ? (
                          <Badge variant="warning">
                            <AlertTriangle className="h-3 w-3" />
                            Outside Session
                          </Badge>
                        ) : (
                          <Badge variant="success">In Session</Badge>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-orange-400">
                        {formatPaiseToINR((entry.team_net_paise ?? entry.amount_paise))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Earnings Trend (Daily / Weekly / Monthly Switcher) */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Earnings Trend ({rangeBounds.label})</CardTitle>
              <CardDescription>Tournament revenue grouped in INR</CardDescription>
            </div>
            <div className="flex rounded-lg border border-zinc-800 bg-[#0d0d11] p-0.5 text-xs">
              {(['daily', 'weekly', 'monthly'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTrendMode(m)}
                  className={`rounded-md px-2.5 py-1 capitalize transition ${
                    trendMode === m
                      ? 'bg-orange-500 text-white'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="h-72">
            {trendChartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-zinc-500">
                No earnings data in the selected date range.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendChartData}>
                  <defs>
                    <linearGradient id="ffmaxGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f97316" stopOpacity={0.45} />
                      <stop offset="95%" stopColor="#ef4444" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272f" />
                  <XAxis dataKey="label" stroke="#71717a" fontSize={11} />
                  <YAxis
                    stroke="#71717a"
                    fontSize={11}
                    tickFormatter={(v) => `₹${v}`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#16161c',
                      borderColor: '#27272f',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                    formatter={(val: number) => [`₹${val.toFixed(2)}`, 'Earnings']}
                  />
                  <Area
                    type="monotone"
                    dataKey="rupees"
                    stroke="#f97316"
                    strokeWidth={2.5}
                    fill="url(#ffmaxGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Paid vs Pending Pie */}
        <Card>
          <CardHeader>
            <CardTitle>Paid vs Pending Dividends</CardTitle>
            <CardDescription>{rangeBounds.label}</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {metrics.dividendsGenerated === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-zinc-500">
                No dividend allocations in this period.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={paidVsPendingData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="48%"
                    innerRadius={56}
                    outerRadius={84}
                    paddingAngle={4}
                  >
                    {paidVsPendingData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#16161c',
                      borderColor: '#27272f',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                    formatter={(val: number) => [`₹${val.toFixed(2)}`, 'Amount']}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Player-Wise Earnings Comparison */}
      <Card>
        <CardHeader>
          <CardTitle>Player-Wise Earnings Comparison ({rangeBounds.label})</CardTitle>
          <CardDescription>Earned, Paid, and Pending dividends per player</CardDescription>
        </CardHeader>
        <CardContent className="h-72">
          {playerChartData.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-zinc-500">
              No player dividend data in this period.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={playerChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272f" />
                <XAxis dataKey="name" stroke="#71717a" fontSize={11} />
                <YAxis stroke="#71717a" fontSize={11} tickFormatter={(v) => `₹${v}`} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#16161c',
                    borderColor: '#27272f',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                  formatter={(val: number) => `₹${val.toFixed(2)}`}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Paid" fill="#22c55e" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Pending" fill="#f59e0b" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* Recent Activity */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Recent Earnings</CardTitle>
            <CardDescription>Latest recorded tournament payouts</CardDescription>
          </div>
          <Link to="/earnings">
            <Button variant="outline" size="sm">
              View All
            </Button>
          </Link>
        </CardHeader>
        <CardContent>
          {allEarnings.length === 0 ? (
            <EmptyState
              title="No tournament earnings yet"
              description="Add your squad players and record your first tournament earning."
              action={isAuthorizedAdmin ? <Link to="/add-earnings">
                  <Button size="sm">Add First Earning</Button>
                </Link> : undefined}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 text-zinc-400">
                  <tr>
                    <th className="py-2.5 pr-4 font-medium">Date (IST)</th>
                    <th className="py-2.5 pr-4 font-medium">Tournament</th>
                    <th className="py-2.5 pr-4 font-medium">Category</th>
                    <th className="py-2.5 pr-4 font-medium">Window</th>
                    <th className="py-2.5 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {allEarnings.slice(0, 6).map((e) => (
                    <tr key={e.id} className="hover:bg-zinc-900/40">
                      <td className="py-3 pr-4 tabular-nums text-zinc-300">
                        {formatISTDate(e.earned_at, 'DD MMM YYYY, hh:mm A')}
                      </td>
                      <td className="py-3 pr-4 font-medium text-zinc-100">
                        {e.tournament_name || 'Tournament Earning'}
                      </td>
                      <td className="py-3 pr-4 text-zinc-400">{e.tournament_type || '—'}</td>
                      <td className="py-3 pr-4">
                        {e.is_outside_session ? (
                          <Badge variant="warning">Outside Session</Badge>
                        ) : (
                          <Badge variant="success">In Session</Badge>
                        )}
                      </td>
                      <td className="py-3 text-right font-semibold tabular-nums text-orange-400">
                        {formatPaiseToINR((e.team_net_paise ?? e.amount_paise))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
