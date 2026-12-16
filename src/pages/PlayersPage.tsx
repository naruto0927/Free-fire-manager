import { useAuth } from '@/contexts/AuthContext';
import React, { useEffect, useState } from 'react';
import { UserPlus, Pencil, Power, Eye, ShieldCheck, ShieldOff, UserRound, Trophy, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import {
  createPlayer,
  fetchAllocations,
  fetchPayments,
  fetchPlayerFinancialSummaries,
  updatePlayer,
} from '@/services/api';
import { formatPaiseToINR } from '@/lib/money';
import { formatISTDate, formatISTDateTime } from '@/lib/datetime';
import type { AllocationSummary, Payment, PlayerFinancialSummary } from '@/types/database';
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
} from '@/components/ui/primitives';
import { EmptyState } from '@/components/shared/EmptyState';
import { PaymentStatusBadge } from '@/components/shared/StatusBadge';

export function PlayersPage() {
  const { isAuthorizedAdmin } = useAuth();
  const [players, setPlayers] = useState<PlayerFinancialSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // Add / Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingPlayer, setEditingPlayer] = useState<PlayerFinancialSummary | null>(null);
  const [name, setName] = useState('');
  const [ign, setIgn] = useState('');
  const [uid, setUid] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Player Detail Modal
  const [detailPlayer, setDetailPlayer] = useState<PlayerFinancialSummary | null>(null);
  const [playerAllocations, setPlayerAllocations] = useState<AllocationSummary[]>([]);
  const [playerPayments, setPlayerPayments] = useState<Payment[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  async function loadPlayers() {
    setLoading(true);
    try {
      const data = await fetchPlayerFinancialSummaries();
      setPlayers(data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load players');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPlayers();
  }, []);

  function openAddModal() {
    setEditingPlayer(null);
    setName('');
    setIgn('');
    setUid('');
    setNotes('');
    setFormOpen(true);
  }

  function openEditModal(p: PlayerFinancialSummary) {
    setEditingPlayer(p);
    setName(p.name);
    setIgn(p.free_fire_ign ?? '');
    setUid(p.free_fire_uid ?? '');
    setNotes(p.notes ?? '');
    setFormOpen(true);
  }

  async function handleSavePlayer(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Player name is required.');
      return;
    }
    setSaving(true);
    try {
      if (editingPlayer) {
        await updatePlayer(editingPlayer.player_id, {
          name: name.trim(),
          free_fire_ign: ign.trim() || null,
          free_fire_uid: uid.trim() || null,
          notes: notes.trim() || null,
        });
        toast.success('Player details updated.');
      } else {
        await createPlayer({
          name: name.trim(),
          free_fire_ign: ign.trim() || undefined,
          free_fire_uid: uid.trim() || undefined,
          notes: notes.trim() || undefined,
        });
        toast.success(`${name.trim()} added to the active squad.`);
      }
      setFormOpen(false);
      await loadPlayers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save player');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(p: PlayerFinancialSummary) {
    try {
      await updatePlayer(p.player_id, { is_active: !p.is_active });
      toast.success(
        !p.is_active
          ? `${p.name} activated for future earnings.`
          : `${p.name} deactivated. Historical earnings and payment history remain intact.`
      );
      await loadPlayers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update status');
    }
  }

  async function openDetail(p: PlayerFinancialSummary) {
    setDetailPlayer(p);
    setDetailLoading(true);
    try {
      const [allocs, pays] = await Promise.all([
        fetchAllocations({ playerId: p.player_id, includeReversed: true }),
        fetchPayments({ playerId: p.player_id }),
      ]);
      setPlayerAllocations(allocs);
      setPlayerPayments(pays);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load player history');
    } finally {
      setDetailLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="arena-hero rounded-xl p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-[.22em] text-amber-300">EGOISTS / Roster</p><h2 className="mb-2 text-2xl font-black italic uppercase">Squad profiles</h2><p className="text-sm text-zinc-400">
            Active squad members share tournament winnings. Historical records remain intact.
          </p>
        </div>
        {isAuthorizedAdmin && <Button onClick={openAddModal}>
          <UserPlus className="h-4 w-4" />
          Add Player
        </Button>}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-52 w-full" />
          ))}
        </div>
      ) : players.length === 0 ? (
        <EmptyState
          title="No squad players added yet"
          description="Add your Free Fire MAX squad members to start splitting tournament earnings automatically."
          action={isAuthorizedAdmin ? <Button onClick={openAddModal}>Add First Player</Button> : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {players.map((p) => (
            <Card
              key={p.player_id}
              className={`arena-player transition ${
                p.is_active ? 'border-zinc-800 hover:border-orange-500/40' : 'border-zinc-800/60 opacity-75'
              }`}
            >
              <CardContent className="p-4 sm:p-5 space-y-4">
                <div className="arena-player-banner flex items-end justify-between gap-3 p-4"><div className="flex h-16 w-16 items-center justify-center border border-amber-400/60 bg-slate-950/80 text-amber-300"><UserRound className="h-8 w-8"/></div><div className="text-right"><p className="text-[10px] font-bold tracking-widest text-amber-300">SQUAD MEMBER</p><p className="mt-1 flex items-center gap-1 text-xs text-zinc-200"><Trophy className="h-3 w-3"/>{p.tournaments_participated} tournaments</p></div></div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-bold text-zinc-100">{p.name}</h3>
                    <p className="truncate text-xs text-zinc-400">
                      {p.free_fire_ign ? `IGN: ${p.free_fire_ign}` : 'No IGN set'}
                      {p.free_fire_uid ? ` • UID: ${p.free_fire_uid}` : ''}
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      Added {formatISTDate(p.created_at)} • {p.tournaments_participated} tournaments
                    </p>
                  </div>
                  <Badge variant={p.is_active ? 'success' : 'default'}>
                    {p.is_active ? (
                      <>
                        <ShieldCheck className="h-3 w-3" /> Active
                      </>
                    ) : (
                      <>
                        <ShieldOff className="h-3 w-3" /> Inactive
                      </>
                    )}
                  </Badge>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl border border-zinc-800 bg-[#0d0d11] p-3 text-center">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-zinc-500">Earned</p>
                    <p className="mt-1 font-mono text-xs font-bold text-zinc-100">
                      {formatPaiseToINR(p.total_earned_paise)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-zinc-500">Paid</p>
                    <p className="mt-1 font-mono text-xs font-bold text-emerald-400">
                      {formatPaiseToINR(p.total_paid_paise)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-zinc-500">Pending</p>
                    <p className="mt-1 font-mono text-xs font-bold text-amber-400">
                      {formatPaiseToINR(p.pending_paise)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <Button variant="outline" size="sm" onClick={() => openDetail(p)}>
                    <Eye className="h-3.5 w-3.5" />
                    Profile
                  </Button>
                  {isAuthorizedAdmin && <div className="flex flex-wrap items-center gap-1.5">
                    <Button variant="ghost" size="sm" onClick={() => openEditModal(p)}>
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button
                      variant={p.is_active ? 'outline' : 'success'}
                      size="sm"
                      onClick={() => handleToggleActive(p)}
                    >
                      <Power className="h-3.5 w-3.5" />
                      {p.is_active ? 'Deactivate' : 'Activate'}
                    </Button>
                  </div>}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Add / Edit Player Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingPlayer ? 'Edit Player Information' : 'Add Squad Player'}
      >
        <form onSubmit={handleSavePlayer} className="space-y-4">
          <div>
            <Label htmlFor="pName">Player Name *</Label>
            <Input
              id="pName"
              placeholder="e.g. Rohan Sharma"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="pIgn">Free Fire IGN (Optional)</Label>
              <Input
                id="pIgn"
                placeholder="e.g. FF_ROHAN_OP"
                value={ign}
                onChange={(e) => setIgn(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="pUid">Free Fire UID (Optional)</Label>
              <Input
                id="pUid"
                placeholder="e.g. 1234567890"
                value={uid}
                onChange={(e) => setUid(e.target.value)}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="pNotes">Notes (Optional)</Label>
            <Textarea
              id="pNotes"
              placeholder="Role (IGL / Rusher / Sniper), UPI note, etc."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : editingPlayer ? 'Update Player' : 'Add Player'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Individual Player Financial Details Modal */}
      <Modal
        open={Boolean(detailPlayer)}
        onClose={() => setDetailPlayer(null)}
        title={detailPlayer ? `${detailPlayer.name} — Squad Profile` : ''}
        description={
          detailPlayer
            ? `${detailPlayer.free_fire_ign ? `IGN: ${detailPlayer.free_fire_ign} • ` : ''}Added ${formatISTDate(detailPlayer.created_at)}`
            : ''
        }
        maxWidth="max-w-3xl"
      >
        {detailPlayer && (
          <div className="space-y-5">
            <div className="arena-player-banner flex flex-wrap items-center gap-4 p-4"><div className="flex h-16 w-16 items-center justify-center border border-amber-400/60 bg-slate-950/80 text-amber-300"><UserRound className="h-8 w-8"/></div><div className="min-w-0 flex-1"><p className="text-xl font-bold break-words">{detailPlayer.free_fire_ign || detailPlayer.name}</p><p className="text-xs text-zinc-400">UID: {detailPlayer.free_fire_uid || "Not set"}</p><p className="text-xs text-zinc-400">{detailPlayer.tournaments_participated} recorded tournaments</p></div>{detailPlayer.free_fire_uid && /^\d{5,15}$/.test(detailPlayer.free_fire_uid) && <a href="https://www.freefirecommunity.com/tools/ff-id-checker" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-md border border-amber-400/50 px-3 py-2 text-xs text-amber-300"><ExternalLink className="h-4 w-4"/> External UID lookup</a>}</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-zinc-800 bg-[#0d0d11] p-3.5">
                <p className="text-[11px] text-zinc-400">Total Earned</p>
                <p className="mt-1 font-mono text-lg font-bold text-zinc-100">
                  {formatPaiseToINR(detailPlayer.total_earned_paise)}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-[#0d0d11] p-3.5">
                <p className="text-[11px] text-zinc-400">Total Paid</p>
                <p className="mt-1 font-mono text-lg font-bold text-emerald-400">
                  {formatPaiseToINR(detailPlayer.total_paid_paise)}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-[#0d0d11] p-3.5">
                <p className="text-[11px] text-zinc-400">Pending Dividend</p>
                <p className="mt-1 font-mono text-lg font-bold text-amber-400">
                  {formatPaiseToINR(detailPlayer.pending_paise)}
                </p>
              </div>
            </div>

            {detailLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : (
              <>
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Earning Allocations ({playerAllocations.length})
                  </h4>
                  <div className="max-h-56 overflow-y-auto rounded-xl border border-zinc-800">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 border-b border-zinc-800 bg-[#0d0d11] text-zinc-400">
                        <tr>
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">Tournament</th>
                          <th className="px-3 py-2 text-right">Share</th>
                          <th className="px-3 py-2 text-right">Paid</th>
                          <th className="px-3 py-2 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/70">
                        {playerAllocations.map((a) => (
                          <tr key={a.allocation_id}>
                            <td className="px-3 py-2 tabular-nums text-zinc-300">
                              {formatISTDate(a.earned_at)}
                            </td>
                            <td className="px-3 py-2 text-zinc-100">
                              {a.tournament_name || 'Tournament'}
                            </td>
                            <td className="px-3 py-2 text-right font-mono">
                              {formatPaiseToINR(a.share_paise)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-emerald-400">
                              {formatPaiseToINR(a.paid_paise)}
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

                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Payment History ({playerPayments.length})
                  </h4>
                  <div className="max-h-48 overflow-y-auto rounded-xl border border-zinc-800">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 border-b border-zinc-800 bg-[#0d0d11] text-zinc-400">
                        <tr>
                          <th className="px-3 py-2">Payment Date (IST)</th>
                          <th className="px-3 py-2">Note</th>
                          <th className="px-3 py-2 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/70">
                        {playerPayments.length === 0 ? (
                          <tr>
                            <td colSpan={3} className="px-3 py-4 text-center text-zinc-500">
                              No payments recorded yet.
                            </td>
                          </tr>
                        ) : (
                          playerPayments.map((pay) => (
                            <tr key={pay.id}>
                              <td className="px-3 py-2 tabular-nums text-zinc-300">
                                {formatISTDateTime(pay.payment_date)}
                              </td>
                              <td className="px-3 py-2 text-zinc-400">
                                {pay.payment_note || '—'}
                              </td>
                              <td
                                className={`px-3 py-2 text-right font-mono font-semibold ${
                                  pay.amount_paise < 0 ? 'text-red-400' : 'text-emerald-400'
                                }`}
                              >
                                {formatPaiseToINR(pay.amount_paise, true)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
