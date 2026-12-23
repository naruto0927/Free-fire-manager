import { Link } from 'react-router-dom';
import { uploadEvidence } from '@/services/evidence';
import { EvidenceInput, EvidenceImage } from '@/components/shared/TournamentEvidence';
import { useAuth } from '@/contexts/AuthContext';
import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Eye,
  Pencil,
  Trash2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  deleteOrReverseEarningRPC,
  fetchAllocations,
  fetchAppSettings,
  fetchEarnings,
  updateEarningRPC,
  updateTournamentRPC,
} from '@/services/api';
import { formatPaiseToINR, paiseToPlainDecimal, parseRupeesToPaise, parseSignedRupeesToPaise } from '@/lib/money';
import {
  formatISTDateTime,
  fromISTDatetimeLocalValue,
  getISTDayKey,
  isWithinOperatingWindow,
  toISTDatetimeLocalValue,
} from '@/lib/datetime';
import type { AllocationSummary, AppSettings, Earning } from '@/types/database';
import {
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Label,
  Modal,
  Skeleton,
  Textarea,
  Select,
} from '@/components/ui/primitives';
import { EmptyState } from '@/components/shared/EmptyState';
import { PaymentStatusBadge } from '@/components/shared/StatusBadge';

const PAGE_SIZE = 12;

export function EarningsHistoryPage() {
  const { isAuthorizedAdmin } = useAuth();
  const [earnings, setEarnings] = useState<Earning[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [page, setPage] = useState(1);

  // Modals
  const [selectedEarning, setSelectedEarning] = useState<Earning | null>(null);
  const [selectedAllocations, setSelectedAllocations] = useState<AllocationSummary[]>([]);
  const [detailOpen, setDetailOpen] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editAmount, setEditAmount] = useState('');
  const [editFee, setEditFee] = useState('');
  const [editResult, setEditResult] = useState<'unknown' | 'won' | 'lost'>('unknown');
  const [editPosition, setEditPosition] = useState('');
  const [resultFilter, setResultFilter] = useState('');
  const [editTournamentName, setEditTournamentName] = useState('');
  const [editTournamentType, setEditTournamentType] = useState('');
  const [editEarnedAtLocal, setEditEarnedAtLocal] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPaidConfirmed, setEditPaidConfirmed] = useState(false);
  const [editReason, setEditReason] = useState('');
  const [editStandings,setEditStandings] = useState<File|null>(null);
  const [editCertificate,setEditCertificate] = useState<File|null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [confirmPaidReversal, setConfirmPaidReversal] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function loadData() {
    setLoading(true);
    try {
      const [eData, sData] = await Promise.all([
        fetchEarnings({ includeInactive: showInactive }),
        fetchAppSettings(),
      ]);
      setEarnings(eData);
      setSettings(sData);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load earnings history');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [showInactive]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minP = minAmount ? parseSignedRupeesToPaise(minAmount) : null;
    const maxP = maxAmount ? parseSignedRupeesToPaise(maxAmount) : null;

    return earnings.filter((e) => {
      if (q) {
        const hay = `${e.tournament_name ?? ''} ${e.tournament_type ?? ''} ${e.description ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (dateFilter && getISTDayKey(e.earned_at) !== dateFilter) return false;
      if (resultFilter && (e.tournament_result ?? 'unknown') !== resultFilter) return false;
      if (minP !== null && (e.team_net_paise ?? e.amount_paise) < minP) return false;
      if (maxP !== null && (e.team_net_paise ?? e.amount_paise) > maxP) return false;
      return true;
    });
  }, [earnings, search, dateFilter, minAmount, maxAmount, resultFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = useMemo(
    () => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filtered, page]
  );

  useEffect(() => {
    setPage(1);
  }, [search, dateFilter, minAmount, maxAmount, showInactive, resultFilter]);

  async function openDetail(earning: Earning) {
    setSelectedEarning(earning);
    setDetailOpen(true);
    try {
      const allocs = await fetchAllocations({ earningId: earning.id, includeReversed: true });
      setSelectedAllocations(allocs);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load allocations');
    }
  }

  async function openEdit(earning: Earning) {
    setSelectedEarning(earning);
    setEditAmount(paiseToPlainDecimal(earning.prize_money_paise ?? earning.amount_paise));
    setEditFee(earning.entry_fee_paise == null ? '' : paiseToPlainDecimal(earning.entry_fee_paise));
    setEditResult(earning.tournament_result ?? 'unknown');
    setEditPosition(earning.position == null ? '' : String(earning.position));
    setEditTournamentName(earning.tournament_name ?? '');
    setEditTournamentType(earning.tournament_type ?? '');
    setEditEarnedAtLocal(toISTDatetimeLocalValue(earning.earned_at));
    setEditDescription(earning.description ?? '');
    setEditStandings(null); setEditCertificate(null);
    setEditPaidConfirmed(false);
    setEditReason('');
    try {
      const allocs = await fetchAllocations({ earningId: earning.id, includeReversed: true });
      setSelectedAllocations(allocs);
    } catch {
      setSelectedAllocations([]);
    }
    setEditOpen(true);
  }

  async function openDelete(earning: Earning) {
    setSelectedEarning(earning);
    setDeleteReason('');
    setConfirmPaidReversal(false);
    try {
      const allocs = await fetchAllocations({ earningId: earning.id, includeReversed: true });
      setSelectedAllocations(allocs);
    } catch {
      setSelectedAllocations([]);
    }
    setDeleteOpen(true);
  }

  const selectedTotalPaid = useMemo(
    () => selectedAllocations.reduce((s, a) => s + a.paid_paise, 0),
    [selectedAllocations]
  );

  async function handleSaveEdit() {
    if (!selectedEarning) return;
    const paise = editResult === 'lost' ? 0 : parseRupeesToPaise(editAmount);
    const fee = editResult === 'unknown' ? 0 : parseRupeesToPaise(editFee);
    const pos = editPosition === '' ? null : Number(editPosition);
    if (paise === null || fee === null || (editResult !== 'lost' && paise <= 0) || (pos !== null && (!Number.isInteger(pos) || pos < 1 || pos > 2147483647))) {
      toast.error('Enter valid prize money, fee and position.');
      return;
    }
    if (selectedTotalPaid > 0 && (!editPaidConfirmed || editReason.trim().length < 3)) {
      toast.error('Confirmation and an adjustment reason are required because payments exist.');
      return;
    }

    const earnedAtISO = fromISTDatetimeLocalValue(editEarnedAtLocal);
    const inWin = isWithinOperatingWindow(
      earnedAtISO,
      settings?.window_start_hour ?? 12,
      settings?.window_end_hour ?? 24
    );

    setSavingEdit(true);
    try {
      const common = {
        earningId: selectedEarning.id,
        tournamentName: editTournamentName,
        tournamentType: editTournamentType,
        description: editDescription,
        earnedAtISO,
        isOutsideSession: !inWin,
        forcePaidAdjustment: editPaidConfirmed,
        adjustmentReason: editReason,
      };
      if (editResult === 'unknown') await updateEarningRPC({...common, amountPaise: paise});
      else {
        const standingsPath = editStandings ? await uploadEvidence(editStandings) : selectedEarning.standings_path;
        const certificatePath = editCertificate ? await uploadEvidence(editCertificate) : selectedEarning.certificate_path;
        await updateTournamentRPC({...common, prizeMoneyPaise: paise, entryFeePaise: fee, result: editResult, position: pos, standingsPath, certificatePath});
      }
      toast.success('Earning updated and original snapshot allocations recalculated.');
      setEditOpen(false);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update earning');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmDelete() {
    if (!selectedEarning) return;
    if (selectedTotalPaid > 0 && (!confirmPaidReversal || deleteReason.trim().length < 3)) {
      toast.error('Please confirm paid reversal and provide an audit reason.');
      return;
    }
    setDeleting(true);
    try {
      const res = await deleteOrReverseEarningRPC({
        earningId: selectedEarning.id,
        confirmPaidReversal,
        reason: deleteReason,
      });
      toast.success(
        res?.status === 'reversed'
          ? 'Earning reversed with audited payment adjustments.'
          : 'Unpaid earning deleted and logged.'
      );
      setDeleteOpen(false);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete/reverse earning');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-zinc-500" />
            <Input
              placeholder="Search tournament name or notes..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter by date"
          />
          <Input
            type="text"
            inputMode="decimal"
            placeholder="Min ₹"
            value={minAmount}
            onChange={(e) => setMinAmount(e.target.value)}
          />
          <Input
            type="text"
            inputMode="decimal"
            placeholder="Max ₹"
            value={maxAmount}
            onChange={(e) => setMaxAmount(e.target.value)}
          />
          <Select aria-label="Tournament result" value={resultFilter} onChange={e => setResultFilter(e.target.value)}><option value="">All results</option><option value="won">Won</option><option value="lost">Lost</option><option value="unknown">Historical / unknown</option></Select>
          <div className="sm:col-span-2 lg:col-span-5 flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-zinc-400">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
                className="h-3.5 w-3.5 accent-orange-500"
              />
              Show reversed / deleted entries
            </label>
            <div className="flex items-center gap-3">
              <span>{filtered.length} record(s) found</span>
              {(search || dateFilter || minAmount || maxAmount || resultFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setDateFilter('');
                    setMinAmount('');
                    setMaxAmount('');
                    setResultFilter('');
                  }}
                  className="text-orange-400 hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-3 p-5">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : paginated.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No earnings match your filters"
                description="Try adjusting your search query or date/amount filters."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 bg-[#0d0d11] text-zinc-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Date & Time (IST)</th>
                    <th className="px-4 py-3 font-medium">Tournament</th>
                    <th className="px-4 py-3 font-medium">Session</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 text-right font-medium">Team net</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/80">
                  {paginated.map((entry) => (
                    <tr key={entry.id} className="hover:bg-zinc-900/40">
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-zinc-300">
                        {formatISTDateTime(entry.earned_at)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-zinc-100">
                          {entry.tournament_name || 'Tournament Earning'}
                        </p>
                        <p className="text-[11px] text-zinc-400">{entry.tournament_result ?? 'unknown'}{entry.position ? ` · #${entry.position}` : ''}</p>
                        {entry.tournament_type && (
                          <p className="text-[11px] text-zinc-500">{entry.tournament_type}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {entry.is_outside_session ? (
                          <Badge variant="warning">
                            <AlertTriangle className="h-3 w-3" />
                            Outside
                          </Badge>
                        ) : (
                          <Badge variant="success">In Session</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={entry.status === 'active' ? 'default' : 'danger'}>
                          {entry.status}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-bold text-orange-400">
                        {formatPaiseToINR(entry.team_net_paise ?? entry.amount_paise)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Link to={"/match-analysis?tournament="+encodeURIComponent(entry.id)} className="rounded-lg px-2 py-1 text-xs font-semibold text-amber-400 hover:bg-zinc-800">Matches</Link>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="View details & dividend split"
                            onClick={() => openDetail(entry)}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          {isAuthorizedAdmin && entry.status === 'active' && (
                            <>
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Edit earning"
                                onClick={() => openEdit(entry)}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Delete or reverse earning"
                                onClick={() => openDelete(entry)}
                                className="text-red-400 hover:text-red-300"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-zinc-800 px-4 py-3 text-xs text-zinc-400">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Prev
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Detail Modal */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={selectedEarning?.tournament_name || 'Earning Details'}
        description={
          selectedEarning ? `Recorded: ${formatISTDateTime(selectedEarning.earned_at)} IST` : ''
        }
        maxWidth="max-w-2xl"
      >
        {selectedEarning && (
          <div className="space-y-4">
            <Link to={"/match-analysis?tournament="+encodeURIComponent(selectedEarning.id)} className="inline-flex rounded-lg border border-amber-500/40 px-3 py-2 text-sm font-semibold text-amber-400">View match analysis</Link>
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-800 bg-[#0d0d11] p-4 text-xs sm:grid-cols-3">
              <div>
                <p className="text-zinc-400">Team net</p>
                <p className="mt-1 font-mono text-base font-bold text-orange-400">
                  {formatPaiseToINR(selectedEarning.team_net_paise ?? selectedEarning.amount_paise)}
                </p>
              </div>
              <div>
                <p className="text-zinc-400">Category</p>
                <p className="mt-1 font-medium text-zinc-100">
                  {selectedEarning.tournament_type || '—'}
                </p>
              </div>
              <div>
                <p className="text-zinc-400">Session</p>
                <p className="mt-1 font-medium text-zinc-100">
                  {selectedEarning.is_outside_session ? 'Outside Session' : 'In Session'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              <div>Result: {selectedEarning.tournament_result ?? 'unknown'}</div>
              <div>Position: {selectedEarning.position ?? 'Unknown'}</div>
              <div>Prize: {selectedEarning.prize_money_paise == null ? 'Unknown' : formatPaiseToINR(selectedEarning.prize_money_paise)}</div>
              <div>Entry fee: {selectedEarning.entry_fee_paise == null ? 'Unknown' : formatPaiseToINR(selectedEarning.entry_fee_paise)}</div>
              <div>Player pool: {formatPaiseToINR(selectedEarning.amount_paise)}</div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">{selectedEarning.standings_path && <EvidenceImage path={selectedEarning.standings_path} label="Overall standings"/>}{selectedEarning.certificate_path && <EvidenceImage path={selectedEarning.certificate_path} label="Certificate"/>}</div>
            {selectedEarning.description && (
              <p className="rounded-xl border border-zinc-800 bg-[#0d0d11] p-3 text-xs text-zinc-300">
                {selectedEarning.description}
              </p>
            )}

            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Historical Player Allocation Snapshot ({selectedAllocations.length} players)
              </h4>
              <div className="overflow-x-auto rounded-xl border border-zinc-800">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-800 bg-[#0d0d11] text-zinc-400">
                    <tr>
                      <th className="px-3 py-2">Player (Snapshot)</th>
                      <th className="px-3 py-2 text-right">Share</th>
                      <th className="px-3 py-2 text-right">Paid</th>
                      <th className="px-3 py-2 text-right">Pending</th>
                      <th className="px-3 py-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {selectedAllocations.map((a) => (
                      <tr key={a.allocation_id}>
                        <td className="px-3 py-2 font-medium text-zinc-100">
                          {a.player_name_snapshot}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-zinc-200">
                          {formatPaiseToINR(a.share_paise)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-emerald-400">
                          {formatPaiseToINR(a.paid_paise)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-amber-400">
                          {formatPaiseToINR(a.pending_paise)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <PaymentStatusBadge status={a.payment_status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Tournament"
        description="Recalculates equal dividends across the original eligible players snapshot."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label>{editResult === 'unknown' ? 'Historical amount (INR)' : 'Prize money (INR)'}</Label>
              <Input
                value={editResult === 'lost' ? '0' : editAmount}
                disabled={editResult === 'lost'}
                onChange={(e) => setEditAmount(e.target.value)}
                className="font-mono"
              />
            </div>
            <div>
              <Label>Date & Time (IST)</Label>
              <Input
                type="datetime-local"
                value={editEarnedAtLocal}
                onChange={(e) => setEditEarnedAtLocal(e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div><Label>Result</Label><Select value={editResult} onChange={e => setEditResult(e.target.value as 'unknown' | 'won' | 'lost')}>{(selectedEarning?.tournament_result ?? 'unknown') === 'unknown' && <option value="unknown">Historical / unknown</option>}<option value="won">Won</option><option value="lost">Lost</option></Select></div>
            {editResult !== 'unknown' && <><div><Label>Entry fee (INR)</Label><Input value={editFee} onChange={e => setEditFee(e.target.value)} inputMode="decimal" /></div><div><Label>Position</Label><Input type="number" min="1" value={editPosition} onChange={e => setEditPosition(e.target.value)} /></div></>}
          </div>
          <div>
            <Label>Tournament Name</Label>
            <Input
              value={editTournamentName}
              onChange={(e) => setEditTournamentName(e.target.value)}
            />
          </div>
          <div>
            <Label>Category</Label>
            <Input
              value={editTournamentType}
              onChange={(e) => setEditTournamentType(e.target.value)}
            />
          </div>
          <div>
            <Label>Description</Label>
            <Textarea
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
            />
          </div>

          {editResult !== 'unknown' && <div className="grid gap-3 sm:grid-cols-2"><EvidenceInput key={selectedEarning?.id+'-s'} label="Replace standings (optional)" onChange={setEditStandings}/><EvidenceInput key={selectedEarning?.id+'-c'} label="Replace certificate (optional)" onChange={setEditCertificate}/></div>}
          {selectedTotalPaid > 0 && (
            <div className="space-y-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
              <p className="font-semibold text-amber-300">
                Payments Already Recorded ({formatPaiseToINR(selectedTotalPaid)})
              </p>
              <p>
                Editing this earning requires explicit confirmation. If a player&apos;s recalculated
                share drops below what was already paid, an audited negative adjustment payment will
                be logged automatically.
              </p>
              <Input
                placeholder="Required audit reason for editing paid earning..."
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
              />
              <label className="flex cursor-pointer items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={editPaidConfirmed}
                  onChange={(e) => setEditPaidConfirmed(e.target.checked)}
                  className="h-4 w-4 accent-orange-500"
                />
                I confirm this audited financial edit
              </label>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveEdit} disabled={savingEdit}>
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete / Reversal Modal */}
      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={selectedTotalPaid > 0 ? 'Reverse Paid Earning' : 'Delete Unpaid Earning'}
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-red-200">
            {selectedTotalPaid > 0 ? (
              <p>
                This earning has <strong>{formatPaiseToINR(selectedTotalPaid)}</strong> in paid
                dividends. Rather than hard-deleting payment history, confirming will mark the
                earning as <strong>reversed</strong> and create offsetting audited adjustment
                records.
              </p>
            ) : (
              <p>
                This earning has no paid dividends. Confirming will soft-delete the entry, remove its
                unpaid allocations, and log the action in the audit trail.
              </p>
            )}
          </div>

          <div>
            <Label>Reason {selectedTotalPaid > 0 ? '(Required)' : '(Optional)'}</Label>
            <Input
              placeholder="e.g. Duplicate entry or tournament prize adjustment"
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
            />
          </div>

          {selectedTotalPaid > 0 && (
            <label className="flex cursor-pointer items-center gap-2 text-zinc-200">
              <input
                type="checkbox"
                checked={confirmPaidReversal}
                onChange={(e) => setConfirmPaidReversal(e.target.checked)}
                className="h-4 w-4 accent-red-500"
              />
              Confirm controlled reversal of paid dividends
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleConfirmDelete} disabled={deleting}>
              {deleting
                ? 'Processing...'
                : selectedTotalPaid > 0
                  ? 'Confirm Reversal'
                  : 'Delete Earning'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
