import { uploadEvidence } from '@/services/evidence';
import { EvidenceInput } from '@/components/shared/TournamentEvidence';
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Users, IndianRupee, Clock } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import { fetchActivePlayers, fetchAppSettings, recordTournamentRPC } from '@/services/api';
import {
  calculateDeterministicSplit,
  formatPaiseToINR,
  parseRupeesToPaise,
} from '@/lib/money';
import {
  formatWindowLabel,
  fromISTDatetimeLocalValue,
  isWithinOperatingWindow,
  toISTDatetimeLocalValue,
} from '@/lib/datetime';
import { generateIdempotencyKey } from '@/lib/utils';
import type { AppSettings, Player } from '@/types/database';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  Skeleton,
  Textarea,
} from '@/components/ui/primitives';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';

const TOURNAMENT_CATEGORIES = [
  'Custom Room / Scrims',
  'Local Squad Tournament',
  'Paid Clash Squad',
  'Full Map Battle Royale',
  'Community Cup',
  'Other',
];

export function AddEarningsPage() {
  const navigate = useNavigate();
  const [params]=useSearchParams();
  const [sessionId,setSessionId]=useState(params.get('session')||'');
  const [pendingSessions,setPendingSessions]=useState<{id:string;title:string;match_date:string}[]>([]);
  const [openAnalysis,setOpenAnalysis]=useState(false);
  useEffect(()=>{supabase.from('match_sessions').select('id,title,match_date').is('earning_id',null).order('created_at',{ascending:false}).then(({data,error})=>{if(error){toast.error('Could not load optional match sessions');return;}setPendingSessions(data??[]);});},[]);
  const [sessionReady,setSessionReady]=useState(!sessionId);
  const [activePlayers, setActivePlayers] = useState<Player[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);

  const [amountInput, setAmountInput] = useState('');
  const [feeInput, setFeeInput] = useState('0');
  const [result, setResult] = useState<'won' | 'lost'>('won');
  const [position, setPosition] = useState('');
  const [tournamentName, setTournamentName] = useState('');
  const [tournamentType, setTournamentType] = useState('Local Squad Tournament');
  const [earnedAtLocal, setEarnedAtLocal] = useState(() => toISTDatetimeLocalValue());
  const [standings, setStandings] = useState<File|null>(null);
  const [certificate, setCertificate] = useState<File|null>(null);
  const [description, setDescription] = useState('');
  const [outsideConfirmed, setOutsideConfirmed] = useState(false);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey('earn'));

  useEffect(() => {
    Promise.all([fetchActivePlayers(), fetchAppSettings()])
      .then(([p, s]) => {
        setActivePlayers(p);
        setSettings(s);
      })
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(()=>{if(!sessionId){setSessionReady(true);return;}let cancelled=false;setSessionReady(false);supabase.from('match_sessions').select('id,title,match_date,earning_id').eq('id',sessionId).single().then(({data,error})=>{if(cancelled)return;if(error||!data){toast.error('Tournament session unavailable');return;}if(data.earning_id){navigate('/match-analysis?tournament='+encodeURIComponent(data.earning_id),{replace:true});return;}setTournamentName(data.title);setEarnedAtLocal(data.match_date+'T12:00');setSessionReady(true);});return()=>{cancelled=true;};},[sessionId,navigate]);

  const prizePaise = result === 'lost' ? 0 : parseRupeesToPaise(amountInput);
  const feePaise = /^0(?:\.0{1,2})?$/.test(feeInput.trim()) ? 0 : parseRupeesToPaise(feeInput);
  const positionNumber = position === '' ? null : Number(position);
  const valid = prizePaise !== null && feePaise !== null && Number.isSafeInteger(prizePaise) && Number.isSafeInteger(feePaise) && prizePaise >= 0 && feePaise >= 0 && (result === 'lost' || prizePaise > 0) && (positionNumber === null || (Number.isSafeInteger(positionNumber) && positionNumber > 0 && positionNumber <= 2147483647));
  const teamNet = valid ? (prizePaise ?? 0) - (feePaise ?? 0) : 0;
  const amountPaise = valid ? Math.max(0, teamNet) : null;
  const earnedAtISO = useMemo(() => fromISTDatetimeLocalValue(earnedAtLocal), [earnedAtLocal]);

  const startHour = settings?.window_start_hour ?? 12;
  const endHour = settings?.window_end_hour ?? 24;

  const isInWindow = useMemo(
    () => isWithinOperatingWindow(earnedAtISO, startHour, endHour),
    [earnedAtISO, startHour, endHour]
  );

  const splitPreview = useMemo(() => {
    if (!amountPaise || amountPaise <= 0 || activePlayers.length === 0) return [];
    return calculateDeterministicSplit(amountPaise, activePlayers);
  }, [amountPaise, activePlayers]);

  const previewSumPaise = useMemo(
    () => splitPreview.reduce((s, r) => s + r.sharePaise, 0),
    [splitPreview]
  );

  function handleValidateAndConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (!sessionReady) {toast.error('Tournament session unavailable');return;}
    if (!valid) {
      toast.error('Enter valid prize money, entry fee and position.');
      return;
    }
    if (activePlayers.length === 0) {
      toast.error('Add and activate at least one squad player before recording earnings.');
      return;
    }
    if (!isInWindow && !outsideConfirmed) {
      toast.warning(
        'This timestamp is outside the daily operating window. Check the outside-session confirmation box to proceed.'
      );
      return;
    }
    setConfirmOpen(true);
  }

  async function handleSaveConfirmed() {
    if (!sessionReady || !valid || prizePaise === null || feePaise === null) return;
    setSubmitting(true);
    try {
      const standingsPath = standings ? await uploadEvidence(standings) : undefined;
      const certificatePath = certificate ? await uploadEvidence(certificate) : undefined;
      let saved;
      if(sessionId){
        const {data,error}=await supabase.rpc('finalize_match_session',{p_session_id:sessionId,p_prize_money_paise:prizePaise,p_entry_fee_paise:feePaise,p_tournament_result:result,p_position:positionNumber,p_standings_path:standingsPath||null,p_certificate_path:certificatePath||null,p_tournament_type:tournamentType,p_description:description,p_earned_at:earnedAtISO,p_is_outside_session:!isInWindow});
        if(error)throw new Error(error.message);saved=data;
      }else saved = await recordTournamentRPC({
        standingsPath, certificatePath,
        prizeMoneyPaise: prizePaise, entryFeePaise: feePaise, result, position: positionNumber,
        tournamentName,
        tournamentType,
        description,
        earnedAtISO,
        isOutsideSession: !isInWindow,
        idempotencyKey,
      });
      toast.success(
        `Tournament saved. Team net: ${formatPaiseToINR(teamNet)}.`
      );
      setConfirmOpen(false);
      setAmountInput('');
      setTournamentName('');
      setDescription('');
      setOutsideConfirmed(false);
      setIdempotencyKey(generateIdempotencyKey('earn'));
      const id = saved?.earning_id;
      navigate(openAnalysis && typeof id === 'string' ? '/match-analysis?tournament='+encodeURIComponent(id) : '/earnings');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save earning');
    } finally {
      setSubmitting(false);
    }
  }

  
  if (loading) {
    return <Skeleton className="h-96 w-full" />;
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
      {/* Entry Form */}
      <Card className="lg:col-span-3">
        <CardHeader>
          <CardTitle>{sessionId?'Finalize tournament result':'Record tournament'}</CardTitle>{sessionId&&<p className="text-sm text-amber-400">Existing match statistics will be linked automatically. Confirm the actual tournament time; noon is a placeholder.</p>}
          <CardDescription>
            Amounts are stored in exact integer paise and split equally among all currently active
            squad players.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleValidateAndConfirm} className="space-y-4">
            <div className="space-y-2 rounded-lg border border-zinc-700 p-3"><Label htmlFor="matchSession">Link existing match analysis (optional)</Label><Select id="matchSession" value={sessionId} disabled={submitting} onChange={e=>{setSessionId(e.target.value);setSessionReady(!e.target.value);}}><option value="">No match analysis — record result only</option>{pendingSessions.map(s=><option key={s.id} value={s.id}>{s.title} · {s.match_date}</option>)}</Select><p className="text-xs text-zinc-400">Select a pending session to finalize its saved matches, or leave unlinked. You can attach new matches later from Tournament History.</p><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={openAnalysis} onChange={e=>setOpenAnalysis(e.target.checked)}/> Open Match Analysis after saving</label></div>
            <fieldset className="space-y-2"><legend className="text-sm font-semibold">Match result</legend><div className="grid grid-cols-2 gap-3">{(['won','lost'] as const).map(value => <button key={value} type="button" aria-pressed={result===value} onClick={()=>setResult(value)} className={`rounded-2xl border p-4 text-left transition ${result===value ? (value==='won' ? 'border-emerald-400 bg-emerald-500/15 text-emerald-300' : 'border-red-400 bg-red-500/15 text-red-300') : 'border-zinc-700 text-zinc-400'}`}><span className="block text-lg font-bold">{value==='won' ? 'Victory' : 'Defeat'}</span><span className="text-xs">{value==='won' ? 'Prize received' : 'Team absorbs loss'}</span></button>)}</div></fieldset>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="amount">Prize Money (INR ₹) *</Label>
                <div className="relative">
                  <IndianRupee className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-orange-400" />
                  <Input
                    id="amount"
                    type="text"
                    inputMode="decimal"
                    placeholder="e.g. 1000 or 1250.50"
                    value={result === 'lost' ? '0' : amountInput}
                    disabled={result === 'lost'}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="pl-9 font-mono text-base font-semibold"
                    required
                  />
                </div>
                {result === 'won' && amountInput && prizePaise === null && (
                  <p className="mt-1 text-[11px] text-red-400">
                    Enter a valid positive number with up to 2 decimal places.
                  </p>
                )}
              </div>

              <div>
                <Label htmlFor="earnedAt">Date & Time (Asia/Kolkata IST) *</Label>
                <Input
                  id="earnedAt"
                  type="datetime-local"
                  value={earnedAtLocal}
                  onChange={(e) => {
                    setEarnedAtLocal(e.target.value);
                    setOutsideConfirmed(false);
                  }}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div><Label htmlFor="fee">Entry Fee (INR)</Label><Input id="fee" inputMode="decimal" value={feeInput} onChange={e => setFeeInput(e.target.value)} required /></div>
              <div><Label htmlFor="position">Overall Position</Label><Input id="position" type="number" min="1" step="1" value={position} onChange={e => setPosition(e.target.value)} /></div>
            </div>
            <p className={teamNet < 0 ? 'text-red-400' : 'text-emerald-400'}>Team net: {formatPaiseToINR(teamNet)} · Player pool: {formatPaiseToINR(amountPaise ?? 0)}</p>
            {/* Operating Window Validation Banner */}
            {isInWindow ? (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
                <Clock className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>
                  Within standard daily operating window ({formatWindowLabel(startHour, endHour)}).
                </span>
              </div>
            ) : (
              <div className="space-y-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div>
                    <p className="font-semibold text-amber-300">Outside Operating Window</p>
                    <p className="mt-0.5">
                      Standard daily sessions run {formatWindowLabel(startHour, endHour)}. This
                      entry will be flagged as an <strong>outside-session</strong> entry while
                      retaining its exact timestamp.
                    </p>
                  </div>
                </div>
                <label className="flex cursor-pointer items-center gap-2 font-medium text-amber-100">
                  <input
                    type="checkbox"
                    checked={outsideConfirmed}
                    onChange={(e) => setOutsideConfirmed(e.target.checked)}
                    className="h-4 w-4 rounded border-amber-500/50 bg-zinc-900 accent-orange-500"
                  />
                  Confirm recording this outside-session earning
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="tournamentName">Tournament Name (Optional)</Label>
                <Input
                  id="tournamentName"
                  placeholder="e.g. Evening Scrims Lobby #4"
                  value={tournamentName}
                  disabled={Boolean(sessionId)}
                  onChange={(e) => setTournamentName(e.target.value)}
                />
              </div>

              <div>
                <Label htmlFor="tournamentType">Tournament Category (Optional)</Label>
                <Select
                  id="tournamentType"
                  value={tournamentType}
                  onChange={(e) => setTournamentType(e.target.value)}
                >
                  {TOURNAMENT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2"><EvidenceInput label="Overall standings (optional)" onChange={setStandings}/><EvidenceInput label="Certificate (optional)" onChange={setCertificate}/></div>
            <div>
              <Label htmlFor="description">Description / Notes (Optional)</Label>
              <Textarea
                id="description"
                placeholder="Booyah bonus, kill points, lobby organizer details..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => navigate('/earnings')}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!sessionReady || !valid || activePlayers.length === 0}
              >
                <CheckCircle2 className="h-4 w-4" />
                Review & save
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Live Equal Dividend Split Preview */}
      <Card className="lg:col-span-2 lg:sticky lg:top-24 self-start">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Dividend Split Preview</CardTitle>
            <Badge variant="info">
              <Users className="h-3 w-3" />
              {activePlayers.length} Active
            </Badge>
          </div>
          <CardDescription>
            Deterministic equal division. Remainder paise (if any) are assigned in roster join
            order so total shares always match the earning exactly.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {activePlayers.length === 0 ? (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-300">
              No active players found. Go to the <strong>Players</strong> page to add or activate
              squad members first.
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-zinc-800 bg-[#0d0d11] p-4">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>Player distribution pool</span>
                  <span className="font-mono text-sm font-bold text-orange-400">
                    {amountPaise ? formatPaiseToINR(amountPaise) : '₹0.00'}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-zinc-400">
                  <span>Eligible Active Players</span>
                  <span className="font-semibold text-zinc-200">{activePlayers.length}</span>
                </div>
                <div className="mt-2 flex items-center justify-between border-t border-zinc-800 pt-2 text-xs text-zinc-400">
                  <span>Allocated Sum Check</span>
                  <span className="font-mono font-semibold text-emerald-400">
                    {formatPaiseToINR(previewSumPaise)}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                {splitPreview.length > 0
                  ? splitPreview.map((row) => (
                      <div
                        key={row.playerId}
                        className="flex items-center justify-between rounded-xl border border-zinc-800/80 bg-[#0f0f14] px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-zinc-100">
                            {row.playerName}
                          </p>
                          {row.ign && (
                            <p className="truncate text-[11px] text-zinc-500">IGN: {row.ign}</p>
                          )}
                        </div>
                        <div className="text-right">
                          <p className="font-mono text-sm font-bold text-emerald-400">
                            {formatPaiseToINR(row.sharePaise)}
                          </p>
                          {row.hasRemainderPaise && (
                            <p className="text-[10px] text-amber-400">+₹0.01 remainder</p>
                          )}
                        </div>
                      </div>
                    ))
                  : activePlayers.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-xl border border-zinc-800/60 bg-[#0f0f14] px-3.5 py-2.5 text-xs text-zinc-400"
                      >
                        <span>{p.name}</span>
                        <span className="font-mono">₹0.00</span>
                      </div>
                    ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Final Confirmation Dialog */}
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleSaveConfirmed}
        loading={submitting}
        title="Confirm Tournament & Dividend Allocation"
        description={`Save team net ${formatPaiseToINR(teamNet)} and player distribution ${formatPaiseToINR(amountPaise ?? 0)}? Losses are deducted using the active player roster.`}
        confirmLabel="Confirm & Save"
      >
        <div className="rounded-xl border border-zinc-800 bg-[#0d0d11] p-3 text-xs space-y-1.5">
          <div className="flex justify-between">
            <span className="text-zinc-400">Tournament:</span>
            <span className="font-medium text-zinc-100">
              {tournamentName || 'Tournament Earning'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-zinc-400">Session Flag:</span>
            <span className={isInWindow ? 'text-emerald-400' : 'text-amber-400'}>
              {isInWindow ? 'Standard Session' : 'Outside Session'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-zinc-400">Exact Total:</span>
            <span className="font-mono font-bold text-orange-400">
              {amountPaise ? formatPaiseToINR(amountPaise) : '₹0.00'}
            </span>
          </div>
        </div>
      </ConfirmDialog>
    </div>
  );
}
