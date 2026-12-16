import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatPaiseToINR, paiseToPlainDecimal } from '@/lib/money';
import { formatISTDateTime, getISTDayKey, nowIST } from '@/lib/datetime';
import type { AllocationSummary, Earning, Payment, PlayerFinancialSummary } from '@/types/database';

export type ReportType =
  | 'daily_earnings'
  | 'monthly_earnings'
  | 'player_dividends'
  | 'payment_history'
  | 'complete_financial';

export type ReportFormat = 'csv' | 'xlsx' | 'pdf';

export interface ReportDataset {
  earnings: Earning[];
  allocations: AllocationSummary[];
  players: PlayerFinancialSummary[];
  payments: (Payment & { player_name?: string; tournament_name?: string | null })[];
  rangeLabel: string;
}

interface TabularReport {
  title: string;
  filename: string;
  headers: string[];
  rows: (string | number)[][];
  summaryLines: string[];
}

function buildTabularReport(type: ReportType, data: ReportDataset): TabularReport {
  const stamp = nowIST().format('YYYYMMDD_HHmm');
  const activeEarnings = data.earnings.filter((e) => e.status === 'active');

  switch (type) {
    case 'daily_earnings': {
      const grouped = new Map<string, { count: number; totalPaise: number; outsideCount: number }>();
      for (const e of activeEarnings) {
        const day = getISTDayKey(e.earned_at);
        const cur = grouped.get(day) ?? { count: 0, totalPaise: 0, outsideCount: 0 };
        cur.count += 1;
        cur.totalPaise += (e.team_net_paise ?? e.amount_paise);
        if (e.is_outside_session) cur.outsideCount += 1;
        grouped.set(day, cur);
      }
      const sortedDays = Array.from(grouped.entries()).sort((a, b) => b[0].localeCompare(a[0]));
      const total = activeEarnings.reduce((acc, e) => acc + (e.team_net_paise ?? e.amount_paise), 0);

      return {
        title: `Daily Earnings Report (${data.rangeLabel})`,
        filename: `ffmax_daily_earnings_${stamp}`,
        headers: ['Date (IST)', 'Entries', 'Outside-Session Entries', 'Total Earnings (INR)'],
        rows: sortedDays.map(([day, val]) => [
          day,
          val.count,
          val.outsideCount,
          paiseToPlainDecimal(val.totalPaise),
        ]),
        summaryLines: [
          `Period: ${data.rangeLabel}`,
          `Total Days: ${sortedDays.length}`,
          `Total Entries: ${activeEarnings.length}`,
          `Total Earnings: ${formatPaiseToINR(total)}`,
        ],
      };
    }

    case 'monthly_earnings': {
      const grouped = new Map<string, { count: number; totalPaise: number }>();
      for (const e of activeEarnings) {
        const month = getISTDayKey(e.earned_at).slice(0, 7);
        const cur = grouped.get(month) ?? { count: 0, totalPaise: 0 };
        cur.count += 1;
        cur.totalPaise += (e.team_net_paise ?? e.amount_paise);
        grouped.set(month, cur);
      }
      const sortedMonths = Array.from(grouped.entries()).sort((a, b) => b[0].localeCompare(a[0]));
      const total = activeEarnings.reduce((acc, e) => acc + (e.team_net_paise ?? e.amount_paise), 0);

      return {
        title: `Monthly Earnings Report (${data.rangeLabel})`,
        filename: `ffmax_monthly_earnings_${stamp}`,
        headers: ['Month (YYYY-MM)', 'Tournaments Recorded', 'Total Earnings (INR)'],
        rows: sortedMonths.map(([month, val]) => [
          month,
          val.count,
          paiseToPlainDecimal(val.totalPaise),
        ]),
        summaryLines: [
          `Period: ${data.rangeLabel}`,
          `Total Months: ${sortedMonths.length}`,
          `Total Earnings: ${formatPaiseToINR(total)}`,
        ],
      };
    }

    case 'player_dividends': {
      const totalEarned = data.players.reduce((s, p) => s + p.total_earned_paise, 0);
      const totalPaid = data.players.reduce((s, p) => s + p.total_paid_paise, 0);
      const totalPending = data.players.reduce((s, p) => s + p.pending_paise, 0);

      return {
        title: `Player-Wise Dividend Report (${data.rangeLabel})`,
        filename: `ffmax_player_dividends_${stamp}`,
        headers: [
          'Player Name',
          'Free Fire IGN',
          'Status',
          'Tournaments',
          'Total Earned (INR)',
          'Total Paid (INR)',
          'Pending (INR)',
        ],
        rows: data.players.map((p) => [
          p.name,
          p.free_fire_ign || '-',
          p.is_active ? 'Active' : 'Inactive',
          p.tournaments_participated,
          paiseToPlainDecimal(p.total_earned_paise),
          paiseToPlainDecimal(p.total_paid_paise),
          paiseToPlainDecimal(p.pending_paise),
        ]),
        summaryLines: [
          `Players: ${data.players.length}`,
          `Total Earned: ${formatPaiseToINR(totalEarned)}`,
          `Total Paid: ${formatPaiseToINR(totalPaid)}`,
          `Total Pending: ${formatPaiseToINR(totalPending)}`,
        ],
      };
    }

    case 'payment_history': {
      const netPaid = data.payments.reduce((s, p) => s + p.amount_paise, 0);
      return {
        title: `Payment History Report (${data.rangeLabel})`,
        filename: `ffmax_payment_history_${stamp}`,
        headers: ['Payment Date (IST)', 'Player', 'Tournament', 'Type', 'Amount (INR)', 'Note'],
        rows: data.payments.map((p) => [
          formatISTDateTime(p.payment_date),
          p.player_name || p.player_id,
          p.tournament_name || 'Tournament Entry',
          p.is_adjustment ? 'Adjustment' : 'Payment',
          paiseToPlainDecimal(p.amount_paise),
          p.payment_note || '-',
        ]),
        summaryLines: [
          `Period: ${data.rangeLabel}`,
          `Total Payment Records: ${data.payments.length}`,
          `Net Disbursed: ${formatPaiseToINR(netPaid)}`,
        ],
      };
    }

    case 'complete_financial': {
      const totalEarned = data.allocations
        .filter((a) => a.earning_status === 'active')
        .reduce((s, a) => s + a.share_paise, 0);
      const totalPaid = data.allocations
        .filter((a) => a.earning_status === 'active')
        .reduce((s, a) => s + a.paid_paise, 0);
      const totalPending = data.allocations
        .filter((a) => a.earning_status === 'active')
        .reduce((s, a) => s + a.pending_paise, 0);

      return {
        title: `Complete Financial Report (${data.rangeLabel})`,
        filename: `ffmax_complete_financial_${stamp}`,
        headers: [
          'Date (IST)',
          'Tournament',
          'Category',
          'Player (Snapshot)',
          'Session',
          'Share (INR)',
          'Paid (INR)',
          'Pending (INR)',
          'Status',
        ],
        rows: data.allocations.map((a) => [
          formatISTDateTime(a.earned_at),
          a.tournament_name || 'Untitled Tournament',
          a.tournament_type || '-',
          a.player_name_snapshot,
          a.is_outside_session ? 'Outside Session' : 'In Session',
          paiseToPlainDecimal(a.share_paise),
          paiseToPlainDecimal(a.paid_paise),
          paiseToPlainDecimal(a.pending_paise),
          a.payment_status.replace('_', ' ').toUpperCase(),
        ]),
        summaryLines: [
          `Period: ${data.rangeLabel}`,
          `Total Allocations: ${data.allocations.length}`,
          `Total Dividends: ${formatPaiseToINR(totalEarned)}`,
          `Total Paid: ${formatPaiseToINR(totalPaid)}`,
          `Total Pending: ${formatPaiseToINR(totalPending)}`,
        ],
      };
    }
  }
}

function escapeCSVCell(value: string | number): string {
  const s = String(value ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportReport(type: ReportType, format: ReportFormat, data: ReportDataset): void {
  const report = buildTabularReport(type, data);

  if (format === 'csv') {
    const csvLines = [
      report.headers.map(escapeCSVCell).join(','),
      ...report.rows.map((row) => row.map(escapeCSVCell).join(',')),
    ];
    const blob = new Blob(['\uFEFF' + csvLines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    triggerDownload(blob, `${report.filename}.csv`);
    return;
  }

  if (format === 'xlsx') {
    const wb = XLSX.utils.book_new();
    const sheetData = [report.headers, ...report.rows];
    const ws = XLSX.utils.aoa_to_sheet(sheetData);
    XLSX.utils.book_append_sheet(wb, ws, 'Report');

    const summaryWs = XLSX.utils.aoa_to_sheet([
      ['Free Fire MAX – Squad Earnings Manager'],
      [report.title],
      [`Generated At (IST): ${nowIST().format('DD MMM YYYY, hh:mm A')}`],
      [],
      ...report.summaryLines.map((line) => [line]),
    ]);
    XLSX.utils.book_append_sheet(wb, summaryWs, 'Summary');
    XLSX.writeFile(wb, `${report.filename}.xlsx`);
    return;
  }

  // PDF format via jsPDF + autoTable
  const doc = new jsPDF({ orientation: report.headers.length > 6 ? 'landscape' : 'portrait' });
  doc.setFillColor(17, 17, 21);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 28, 'F');

  doc.setTextColor(249, 115, 22);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text('FREE FIRE MAX – SQUAD EARNINGS MANAGER', 14, 12);

  doc.setTextColor(228, 228, 231);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(report.title, 14, 19);
  doc.text(`Generated: ${nowIST().format('DD MMM YYYY, hh:mm A')} IST`, 14, 24);

  let y = 35;
  doc.setTextColor(39, 39, 42);
  doc.setFontSize(9.5);
  for (const line of report.summaryLines) {
    doc.text(line, 14, y);
    y += 5;
  }

  autoTable(doc, {
    startY: y + 3,
    head: [report.headers],
    body: report.rows,
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [24, 24, 27], textColor: [249, 115, 22], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [244, 244, 245] },
  });

  doc.save(`${report.filename}.pdf`);
}

export function exportFullJSONBackup(payload: Record<string, unknown>): void {
  const stamp = nowIST().format('YYYYMMDD_HHmm');
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  triggerDownload(blob, `ffmax_full_backup_${stamp}.json`);
}
