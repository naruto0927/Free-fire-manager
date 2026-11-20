import { useState } from 'react';
import { FileSpreadsheet, FileText, FileDown } from 'lucide-react';
import { toast } from 'sonner';
import {
  fetchAllocations,
  fetchEarnings,
  fetchPayments,
  fetchPlayerFinancialSummaries,
} from '@/services/api';
import { getDateRangeBounds, nowIST } from '@/lib/datetime';
import { exportReport, type ReportFormat, type ReportType } from '@/lib/reports';
import type { DateRangePreset } from '@/types/database';
import {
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

const REPORT_CARDS: { id: ReportType; title: string; description: string }[] = [
  {
    id: 'daily_earnings',
    title: 'Daily Earnings Report',
    description: 'Calendar-day IST totals, tournament entry counts, and outside-session flags.',
  },
  {
    id: 'monthly_earnings',
    title: 'Monthly Earnings Report',
    description: 'Month-by-month squad revenue aggregation and tournament counts.',
  },
  {
    id: 'player_dividends',
    title: 'Player-Wise Dividend Report',
    description: 'Lifetime earned, paid, and pending dividend balances for every squad member.',
  },
  {
    id: 'payment_history',
    title: 'Payment History Report',
    description: 'Complete log of dividend disbursements and audited payment adjustments.',
  },
  {
    id: 'complete_financial',
    title: 'Complete Financial Report',
    description: 'Granular ledger of every tournament earning, player snapshot share, and payout status.',
  },
];

export function ReportsPage() {
  const [preset, setPreset] = useState<DateRangePreset>('this_month');
  const [customStart, setCustomStart] = useState(() => nowIST().startOf('month').format('YYYY-MM-DD'));
  const [customEnd, setCustomEnd] = useState(() => nowIST().format('YYYY-MM-DD'));
  const [busyKey, setBusyKey] = useState<string | null>(null);

  async function handleExport(type: ReportType, format: ReportFormat) {
    const key = `${type}_${format}`;
    setBusyKey(key);
    try {
      const bounds = getDateRangeBounds(preset, customStart, customEnd);
      const [earnings, allocations, players, payments] = await Promise.all([
        fetchEarnings({ startISO: bounds.startISO, endISO: bounds.endISO }),
        fetchAllocations({ startISO: bounds.startISO, endISO: bounds.endISO }),
        fetchPlayerFinancialSummaries(),
        fetchPayments({ startISO: bounds.startISO, endISO: bounds.endISO }),
      ]);

      const playerMap = new Map(players.map((p) => [p.player_id, p.name]));
      const allocMap = new Map(allocations.map((a) => [a.allocation_id, a.tournament_name]));

      const enrichedPayments = payments.map((p) => ({
        ...p,
        player_name: playerMap.get(p.player_id) ?? p.player_id,
        tournament_name: allocMap.get(p.allocation_id) ?? null,
      }));

      exportReport(type, format, {
        earnings,
        allocations,
        players,
        payments: enrichedPayments,
        rangeLabel: bounds.label,
      });

      toast.success(`Downloaded ${format.toUpperCase()} report.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate report');
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Report Date Range</CardTitle>
          <CardDescription>
            Select the period applied to Daily, Monthly, Payment History, and Complete Financial
            exports.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <Label>Date Preset</Label>
            <Select
              value={preset}
              onChange={(e) => setPreset(e.target.value as DateRangePreset)}
            >
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="last_7_days">Last 7 Days</option>
              <option value="last_30_days">Last 30 Days</option>
              <option value="this_month">This Month</option>
              <option value="previous_month">Previous Month</option>
              <option value="custom">Custom Range</option>
            </Select>
          </div>
          {preset === 'custom' && (
            <>
              <div>
                <Label>Start Date (IST)</Label>
                <Input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                />
              </div>
              <div>
                <Label>End Date (IST)</Label>
                <Input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {REPORT_CARDS.map((card) => (
          <Card key={card.id}>
            <CardHeader>
              <CardTitle>{card.title}</CardTitle>
              <CardDescription>{card.description}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={busyKey !== null}
                onClick={() => handleExport(card.id, 'csv')}
              >
                <FileDown className="h-3.5 w-3.5" />
                {busyKey === `${card.id}_csv` ? 'Generating...' : 'CSV'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={busyKey !== null}
                onClick={() => handleExport(card.id, 'xlsx')}
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
                {busyKey === `${card.id}_xlsx` ? 'Generating...' : 'Excel (XLSX)'}
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={busyKey !== null}
                onClick={() => handleExport(card.id, 'pdf')}
              >
                <FileText className="h-3.5 w-3.5" />
                {busyKey === `${card.id}_pdf` ? 'Generating...' : 'PDF'}
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
