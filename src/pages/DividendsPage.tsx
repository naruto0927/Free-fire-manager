import { useAuth } from '@/contexts/AuthContext';
import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Wallet, History, SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import {
  adjustPaymentRPC,
  deductPlayerPending,
  fetchPlayerDeductions,
  fetchAllocations,
  fetchPayments,
  fetchPlayers,
  recordPaymentRPC,
} from '@/services/api';
import {
  formatPaiseToINR,
  paiseToPlainDecimal,
  parseRupeesToPaise,
  parseSignedRupeesToPaise,
} from '@/lib/money';
import {
  formatISTDate,
  formatISTDateTime,
  fromISTDatetimeLocalValue,
  getISTDayKey,
  toISTDatetimeLocalValue,
} from '@/lib/datetime';
import { generateIdempotencyKey } from '@/lib/utils';
import type { AllocationSummary, Payment, PaymentStatus, Player, PlayerDeduction } from '@/types/database';
import {
  Button,
  Card,
  CardContent,
  Input,
  Label,
  Modal,
  Select,
  Skeleton,
} from '@/components/ui/primitives';
import { EmptyState } from '@/components/shared/EmptyState';
import { PaymentStatusBadge } from '@/components/shared/StatusBadge';

export function DividendsPage() {
  const { isAuthorizedAdmin } = useAuth();
  const [allocations, setAllocations] = useState<AllocationSummary[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);

  const [deductions,setDeductions] = useState<PlayerDeduction[]>([]);
  const [deductOpen,setDeductOpen] = useState(false);
  const [deductPlayer,setDeductPlayer] = useState('');
  const [deductAmount,setDeductAmount] = useState('');
  const [deductReason,setDeductReason] = useState('');
  const [deductRequest,setDeductRequest] = useState('');
  const [deductBusy,setDeductBusy] = useState(false);

  // Filters
  const [playerFilter, setPlayerFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Payment modal (full or partial)
  const [payModalAlloc, setPayModalAlloc] = useState<AllocationSummary | null>(null);
  const [payAmountInput, setPayAmountInput] = useState('');
  const [payDateLocal, setPayDateLocal] = useState(() => toISTDatetimeLocalValue());
  const [payNote, setPayNote] = useState('');
  const [payIdempotencyKey, setPayIdempotencyKey] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);

  // History & Adjustment modal
  const [historyAlloc, setHistoryAlloc] = useState<AllocationSummary | null>(null);
  const [allocPayments, setAllocPayments] = useState<Payment[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [adjustDeltaInput, setAdjustDeltaInput] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [submittingAdjust, setSubmittingAdjust] = useState(false);

  async function loadData() {
    setLoading(true);
    try {
      const [aData, pData, dData] = await Promise.all([fetchAllocations(), fetchPlayers(), fetchPlayerDeductions()]);
      setDeductions(dData);
      setAllocations(aData);
      setPlayers(pData);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load dividends');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  const filtered = useMemo(() => {
    return allocations.filter((a) => {
      if (playerFilter !== 'all' && a.player_id !== playerFilter) return false;
      if (statusFilter !== 'all' && a.payment_status !== statusFilter) return false;
      const day = getISTDayKey(a.earned_at);
      if (startDate && day < startDate) return false;
      if (endDate && day > endDate) return false;
      return true;
    });
  }, [allocations, playerFilter, statusFilter, startDate, endDate]);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, a) => {
        acc.earned += a.share_paise;
        acc.paid += a.paid_paise;
        acc.pending += a.pending_paise;
        return acc;
      },
      { earned: 0, paid: 0, pending: 0 }
    );
  }, [filtered]);

  const defeatDeduction = filtered.reduce((sum, a) => sum + (a.loss_paise ?? 0), 0);
  const customDeduction = filtered.reduce((sum,a)=>sum+(a.deduction_paise ?? 0),0);
  const adjustedPending = totals.pending;
  const playerNet = useMemo(() => {
    const result = new Map<string, number>();
    for (const a of allocations) result.set(a.player_id, (result.get(a.player_id) ?? 0) + a.pending_paise);
    return result;
  }, [allocations]);
  const payable = (a: AllocationSummary) => Math.max(0, Math.min(a.pending_paise, playerNet.get(a.player_id) ?? 0));

  function openDeduction() {
    setDeductPlayer(playerFilter==='all' ? '' : playerFilter);
    setDeductAmount('');setDeductReason('');setDeductRequest(crypto.randomUUID());setDeductOpen(true);
  }
  async function saveDeduction() {
    const amount=parseRupeesToPaise(deductAmount);
    if(!deductPlayer || !amount || amount<1 || amount>(playerNet.get(deductPlayer) ?? 0) || deductReason.trim().length<3 || deductReason.trim().length>500) {
      toast.error('Choose a player, valid unpaid amount and reason (3–500 characters).');return;
    }
    setDeductBusy(true);
    try { await deductPlayerPending(deductPlayer,amount,deductReason.trim(),deductRequest); toast.success('Deduction recorded.');setDeductOpen(false);await loadData(); }
    catch(err){toast.error(err instanceof Error ? err.message : 'Deduction failed');}
    finally{setDeductBusy(false);}
  }

  function openPaymentModal(alloc: AllocationSummary, fullPay: boolean) {
    setPayModalAlloc(alloc);
    setPayAmountInput(fullPay ? paiseToPlainDecimal(payable(alloc)) : '');
    setPayDateLocal(toISTDatetimeLocalValue());
    setPayNote(fullPay ? 'Full dividend settlement' : '');
    setPayIdempotencyKey(generateIdempotencyKey('pay'));
  }

  async function handleSubmitPayment() {
    if (!payModalAlloc) return;
    const paise = parseRupeesToPaise(payAmountInput);
    if (!paise || paise <= 0) {
      toast.error('Enter a valid positive payment amount.');
      return;
    }
    if (paise > payable(payModalAlloc)) {
      toast.error(
        `Payment cannot exceed the outstanding pending balance (${formatPaiseToINR(payable(payModalAlloc))}).`
      );
      return;
    }

    setSubmittingPay(true);
    try {
      await recordPaymentRPC({
        allocationId: payModalAlloc.allocation_id,
        amountPaise: paise,
        paymentDateISO: fromISTDatetimeLocalValue(payDateLocal),
        paymentNote: payNote,
        idempotencyKey: payIdempotencyKey,
      });
      toast.success(
        `Recorded ${formatPaiseToINR(paise)} payment for ${payModalAlloc.player_name_snapshot}.`
      );
      setPayModalAlloc(null);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to record payment');
    } finally {
      setSubmittingPay(false);
    }
  }

  async function openHistoryModal(alloc: AllocationSummary) {
    setHistoryAlloc(alloc);
    setAdjustDeltaInput('');
    setAdjustReason('');
    setLoadingHistory(true);
    try {
      const list = await fetchPayments({ allocationId: alloc.allocation_id });
      setAllocPayments(list);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load payment history');
    } finally {
      setLoadingHistory(false);
    }
  }

  async function handleSubmitAdjustment() {
    if (!historyAlloc) return;
    const delta = parseSignedRupeesToPaise(adjustDeltaInput);
    if (!delta || delta === 0) {
      toast.error('Enter a non-zero signed amount (e.g. -50 or +25.00).');
      return;
    }
    if (adjustReason.trim().length < 3) {
      toast.error('Provide an audit reason for this payment adjustment.');
      return;
    }

    setSubmittingAdjust(true);
    try {
      await adjustPaymentRPC({
        allocationId: historyAlloc.allocation_id,
        deltaPaise: delta,
        reason: adjustReason.trim(),
      });
      toast.success('Audited payment adjustment recorded.');
      const updatedList = await fetchPayments({ allocationId: historyAlloc.allocation_id });
      setAllocPayments(updatedList);
      setAdjustDeltaInput('');
      setAdjustReason('');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to adjust payment');
    } finally {
      setSubmittingAdjust(false);
    }
  }

  return (
    <div className="space-y-5">
      {isAuthorizedAdmin && <div className="flex justify-end"><Button variant="danger" onClick={openDeduction} disabled={loading}>Deduct player earnings</Button></div>}
      {/* Filtered Summary Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-zinc-400">Filtered Total Earned</p>
            <p className="mt-1 font-mono text-xl font-bold text-zinc-100">
              {formatPaiseToINR(totals.earned)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-zinc-400">Filtered Total Paid</p>
            <p className="mt-1 font-mono text-xl font-bold text-emerald-400">
              {formatPaiseToINR(totals.paid)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-zinc-400">Filtered Pending Balance</p>
            <p className={`mt-1 font-mono text-xl font-bold ${adjustedPending < 0 ? 'text-red-400' : 'text-amber-400'}`}>
              {loading ? '—' : formatPaiseToINR(adjustedPending)}
            </p>
            <div className="mt-2 space-y-1 text-xs text-zinc-400"><p>Before deductions: {formatPaiseToINR(totals.pending + defeatDeduction + customDeduction)}</p><p className="text-red-400">Defeat fees: {formatPaiseToINR(-defeatDeduction)}</p><p className="text-red-400">Custom deductions: {formatPaiseToINR(-customDeduction)}</p></div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label>Player</Label>
            <Select value={playerFilter} onChange={(e) => setPlayerFilter(e.target.value)}>
              <option value="all">All Players</option>
              {players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} {!p.is_active ? '(Inactive)' : ''}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Payment Status</Label>
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | PaymentStatus)}
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="partially_paid">Partially Paid</option>
              <option value="paid">Paid</option>
            </Select>
          </div>
          <div>
            <Label>From Date (IST)</Label>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          <div>
            <Label>To Date (IST)</Label>
            <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      {/* Allocations Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-3 p-5">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No dividend allocations found"
                description="Record tournament earnings or adjust your filters."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 bg-[#0d0d11] text-zinc-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Player</th>
                    <th className="px-4 py-3 font-medium">Tournament</th>
                    <th className="px-4 py-3 text-right font-medium">Earned</th>
                    <th className="px-4 py-3 text-right font-medium">Paid</th>
                    <th className="px-4 py-3 text-right font-medium">Pending</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/80">
                  {filtered.map((a) => (
                    <tr key={a.allocation_id} className="hover:bg-zinc-900/40">
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-zinc-300">
                        {formatISTDate(a.earned_at)}
                      </td>
                      <td className="px-4 py-3 font-medium text-zinc-100">
                        {a.player_name_snapshot}
                      </td>
                      <td className="px-4 py-3 text-zinc-400">
                        {a.tournament_name || 'Tournament Earning'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-zinc-200">
                        {formatPaiseToINR(a.share_paise)}{Boolean(a.deduction_paise) && <p className="text-red-400">Deducted: {formatPaiseToINR(-(a.deduction_paise ?? 0))}</p>}{Boolean(a.loss_paise) && <p className="text-red-400">Loss: {formatPaiseToINR(-(a.loss_paise ?? 0))}</p>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-emerald-400">
                        {formatPaiseToINR(a.paid_paise)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-semibold text-amber-400">
                        {formatPaiseToINR(a.pending_paise)}
                      </td>
                      <td className="px-4 py-3">
                        <PaymentStatusBadge status={a.payment_status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {isAuthorizedAdmin && payable(a) > 0 && (
                            <>
                              <Button
                                variant="success"
                                size="sm"
                                onClick={() => openPaymentModal(a, true)}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Pay available
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => openPaymentModal(a, false)}
                              >
                                <Wallet className="h-3.5 w-3.5" />
                                Partial
                              </Button>
                            </>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            title="View payment history & adjustments"
                            onClick={() => openHistoryModal(a)}
                          >
                            <History className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card><CardContent className="space-y-3 p-4"><h2 className="font-bold">Deduction history</h2>
      {deductions.filter(d=>filtered.some(a=>a.allocation_id===d.allocation_id)).length===0 ? <p className="text-sm text-zinc-400">No deductions in this view.</p> : deductions.filter(d=>filtered.some(a=>a.allocation_id===d.allocation_id)).sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(d=><div key={d.id} className="border-b border-zinc-800 pb-3 text-sm"><div className="flex justify-between gap-3"><strong>{allocations.find(a=>a.allocation_id===d.allocation_id)?.player_name_snapshot}</strong><span className="text-red-400">{formatPaiseToINR(-d.amount_paise)}</span></div><p className="break-words text-zinc-300">{d.reason}</p><p className="text-xs text-zinc-500">{formatISTDateTime(d.created_at)}</p></div>)}
      </CardContent></Card>
      <Modal open={deductOpen} onClose={()=>{if(!deductBusy)setDeductOpen(false);}} title="Deduct unpaid earnings" description="Only unpaid balances can be deducted. Existing payments remain unchanged.">
      <div className="space-y-4"><div><Label>Player</Label><Select value={deductPlayer} onChange={e=>setDeductPlayer(e.target.value)} disabled={deductBusy}><option value="">Select player</option>{players.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</Select></div>
      <p className="text-sm text-zinc-300">Available pending: {formatPaiseToINR(playerNet.get(deductPlayer) ?? 0)}</p>
      <div><Label>Deduction amount (₹)</Label><Input inputMode="decimal" value={deductAmount} onChange={e=>setDeductAmount(e.target.value)} disabled={deductBusy}/></div>
      <div><Label>Reason (required)</Label><Input value={deductReason} maxLength={500} onChange={e=>setDeductReason(e.target.value)} disabled={deductBusy}/></div>
      <p className="text-sm">Balance after deduction: {formatPaiseToINR((playerNet.get(deductPlayer) ?? 0)-(parseRupeesToPaise(deductAmount) ?? 0))}</p>
      <Button variant="danger" className="w-full" disabled={deductBusy} onClick={saveDeduction}>{deductBusy?'Saving…':'Confirm deduction'}</Button></div></Modal>
      {/* Record Full / Partial Payment Modal */}
      <Modal
        open={Boolean(payModalAlloc)}
        onClose={() => setPayModalAlloc(null)}
        title="Record Dividend Payment"
        description={
          payModalAlloc
            ? `${payModalAlloc.player_name_snapshot} • Outstanding: ${formatPaiseToINR(payModalAlloc.pending_paise)}`
            : ''
        }
        maxWidth="max-w-md"
      >
        {payModalAlloc && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2 rounded-xl border border-zinc-800 bg-[#0d0d11] p-3 text-center text-xs">
              <div>
                <p className="text-zinc-500">Share</p>
                <p className="font-mono font-semibold">{formatPaiseToINR(payModalAlloc.share_paise)}</p>
              </div>
              <div>
                <p className="text-zinc-500">Paid</p>
                <p className="font-mono font-semibold text-emerald-400">
                  {formatPaiseToINR(payModalAlloc.paid_paise)}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Pending</p>
                <p className="font-mono font-semibold text-amber-400">
                  {formatPaiseToINR(payModalAlloc.pending_paise)}
                </p>
              </div>
            </div>

            <div>
              <Label>Payment Amount (INR ₹) *</Label>
              <Input
                type="text"
                inputMode="decimal"
                placeholder={`Max ${paiseToPlainDecimal(payable(payModalAlloc))}`}
                value={payAmountInput}
                onChange={(e) => setPayAmountInput(e.target.value)}
                className="font-mono"
              />
            </div>

            <div>
              <Label>Payment Date & Time (IST)</Label>
              <Input
                type="datetime-local"
                value={payDateLocal}
                onChange={(e) => setPayDateLocal(e.target.value)}
              />
            </div>

            <div>
              <Label>Payment Note (UPI Ref / Method)</Label>
              <Input
                placeholder="e.g. GPay / PhonePe UTR #..."
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setPayModalAlloc(null)}>
                Cancel
              </Button>
              <Button variant="success" onClick={handleSubmitPayment} disabled={submittingPay}>
                {submittingPay ? 'Saving...' : 'Confirm Payment'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Payment History & Audited Adjustment Modal */}
      <Modal
        open={Boolean(historyAlloc)}
        onClose={() => setHistoryAlloc(null)}
        title="Payment History & Audited Adjustments"
        description={
          historyAlloc
            ? `${historyAlloc.player_name_snapshot} • ${historyAlloc.tournament_name || 'Tournament'}`
            : ''
        }
        maxWidth="max-w-xl"
      >
        {historyAlloc && (
          <div className="space-y-5">
            {loadingHistory ? (
              <Skeleton className="h-32 w-full" />
            ) : (
              <div className="max-h-56 overflow-y-auto rounded-xl border border-zinc-800">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-800 bg-[#0d0d11] text-zinc-400">
                    <tr>
                      <th className="px-3 py-2">Date (IST)</th>
                      <th className="px-3 py-2">Note</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {allocPayments.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="px-3 py-5 text-center text-zinc-500">
                          No payments recorded for this allocation yet.
                        </td>
                      </tr>
                    ) : (
                      allocPayments.map((p) => (
                        <tr key={p.id}>
                          <td className="px-3 py-2 tabular-nums text-zinc-300">
                            {formatISTDateTime(p.payment_date)}
                          </td>
                          <td className="px-3 py-2 text-zinc-400">{p.payment_note || '—'}</td>
                          <td
                            className={`px-3 py-2 text-right font-mono font-semibold ${
                              p.amount_paise < 0 ? 'text-red-400' : 'text-emerald-400'
                            }`}
                          >
                            {formatPaiseToINR(p.amount_paise, true)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Audited Adjustment Section */}
            {isAuthorizedAdmin && <div className="space-y-3 rounded-xl border border-zinc-800 bg-[#0d0d11] p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
                <SlidersHorizontal className="h-3.5 w-3.5 text-orange-400" />
                Record Audited Payment Adjustment
              </div>
              <p className="text-[11px] text-zinc-400">
                Correct an over-recorded or mis-entered payment using a signed delta (e.g.,{' '}
                <code className="font-mono text-zinc-200">-100</code> to reverse ₹100.00). All
                adjustments are permanently logged.
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Input
                  placeholder="Delta (e.g. -50)"
                  value={adjustDeltaInput}
                  onChange={(e) => setAdjustDeltaInput(e.target.value)}
                  className="font-mono text-xs"
                />
                <Input
                  placeholder="Audit reason (required)"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="sm:col-span-2 text-xs"
                />
              </div>
              <div className="flex justify-end">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={handleSubmitAdjustment}
                  disabled={submittingAdjust}
                >
                  {submittingAdjust ? 'Logging...' : 'Apply Audited Adjustment'}
                </Button>
              </div>
            </div>}
          </div>
        )}
      </Modal>
    </div>
  );
}
