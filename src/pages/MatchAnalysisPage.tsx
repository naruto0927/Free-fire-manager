import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { fetchPlayers, fetchEarnings } from '@/services/api';
import type { Player, Earning } from '@/types/database';
import { Button, Card, CardContent, Input, Label, Select } from '@/components/ui/primitives';

const DEFAULT_POINTS=[12,9,8,7,6,5,4,3,2,1,0,0];
type Row={name:string;player_id:string;reviewed:boolean;kills:string};
type Stat={player_id:string;kills:number};
type Draft={hash:string;file:string;placement:string;rows:Row[]};
type Session={id:string;title:string;match_date:string;status:'in_progress'|'awaiting_results'|'completed';earning_id:string|null};
type Match={session_id:string|null;id:string;earning_id:string|null;tournament_label:string;match_date:string;screenshot_hash:string;placement:number;placement_points:number;guest_kills:number;team_kills:number;total_points:number;player_stats:Stat[]};
const blank=():Row=>({name:'',player_id:'',reviewed:false,kills:''});
const norm=(v:string)=>v.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g,'');
function matchPlayer(name:string,players:Player[]){
 const n=norm(name);if(!n)return '';
 const keys=(p:Player)=>[norm(p.name),norm(p.free_fire_ign||'')].filter(Boolean);
 const exact=players.filter(p=>keys(p).includes(n));
 if(exact.length===1)return exact[0].id;
 return '';
}
function int(v:string,max=1000000){return /^\d+$/.test(v)&&Number(v)<=max?Number(v):NaN;}
type OCRWorker={recognize:(c:HTMLCanvasElement)=>Promise<{data:{text:string;confidence:number}}>;setParameters:(p:Record<string,string>)=>Promise<unknown>;terminate:()=>Promise<void>};
type OCRLib={createWorker:(lang:string)=>Promise<OCRWorker>};
let ocrLoad:Promise<OCRLib>|undefined;
function loadOCR():Promise<OCRLib>{
 if(!ocrLoad)ocrLoad=new Promise<OCRLib>((resolve,reject)=>{
  const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';script.async=true;
  script.onload=()=>{const lib=(window as unknown as {Tesseract?:OCRLib}).Tesseract;if(lib)resolve(lib);else reject(new Error('OCR engine unavailable'));};
  script.onerror=()=>{script.remove();reject(new Error('OCR download failed'));};document.head.appendChild(script);
 }).catch(e=>{ocrLoad=undefined;throw e;});
 return ocrLoad;
}
async function readScreenshot(file:File,worker:OCRWorker,players:Player[]):Promise<Pick<Draft,'placement'|'rows'>>{
 const bitmap=await createImageBitmap(file);
 try {
  if(bitmap.width/bitmap.height<1.8||bitmap.width/bitmap.height>2.5)throw new Error('Unsupported screenshot layout');
  const read=async(x:number,y:number,w:number,h:number,mode:'name'|'number'|'rank',pass:number)=>{
   const c=document.createElement('canvas');const scale=pass===2?5:4;const pad=18;
   c.width=Math.max(1,Math.round(bitmap.width*w*scale))+pad*2;c.height=Math.max(1,Math.round(bitmap.height*h*scale))+pad*2;
   const ctx=c.getContext('2d');if(!ctx)throw new Error('Canvas unavailable');
   ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
   ctx.drawImage(bitmap,bitmap.width*x,bitmap.height*y,bitmap.width*w,bitmap.height*h,pad,pad,c.width-pad*2,c.height-pad*2);
   const pixels=ctx.getImageData(pad,pad,c.width-pad*2,c.height-pad*2);
   const values=pixels.data;
   for(let i=0;i<values.length;i+=4){const v=.299*values[i]+.587*values[i+1]+.114*values[i+2];const out=pass===1?255-v:pass===2?(v>115?0:255):(v>165?0:255);values[i]=values[i+1]=values[i+2]=out;}
   ctx.putImageData(pixels,pad,pad);
   await worker.setParameters({tessedit_pageseg_mode:mode==='number'?(pass===1?'8':'7'):'7',tessedit_char_whitelist:mode==='number'?'0123456789':mode==='rank'?'0123456789#/':'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 -_!|'});
   const {data}=await worker.recognize(c);return {text:data.text.trim(),confidence:data.confidence};
  };
  type Reading={text:string;confidence:number};
  function vote(readings:Reading[],parse:(t:string)=>string){
   const candidates=new Map<string,{count:number;confidence:number}>();
   for(const r of readings){const v=parse(r.text);if(!v)continue;const a=candidates.get(v)||{count:0,confidence:0};a.count++;a.confidence+=r.confidence||0;candidates.set(v,a);}
   const ranked=[...candidates.entries()].sort((a,b)=>b[1].count-a[1].count||b[1].confidence-a[1].confidence);
   // No confident agreement means manual review, never silently substitute zero.
   return ranked[0]&&ranked[0][1].count>=2&&(!ranked[1]||ranked[0][1].count>ranked[1][1].count)?ranked[0][0]:'';
  }
  const ranks:Reading[]=[];
  for(let p=0;p<3;p++)ranks.push(await read(.425,.105,.15,.125,'rank',p));
  const placement=vote(ranks,t=>{const v=t.match(/#?\s*(\d{1,2})\s*\/\s*\d{1,2}/)?.[1]||'';return int(v,12)>0?String(Number(v)):'';});
  const rows:Row[]=[];
  for(let i=0;i<4;i++){
   const y=.444+i*.085;
   const names:Reading[]=[];
   for(let p=0;p<3;p++)names.push(await read(.178,y,.125,.031,'name',p));
   const r=blank();names.sort((a,b)=>b.confidence-a.confidence);r.name=names[0]?.text||'';
   const mapped=[...new Set(names.map(n=>matchPlayer(n.text,players)).filter(Boolean))];
   if(mapped.length===1){r.player_id=mapped[0];r.name=names.find(n=>matchPlayer(n.text,players)===r.player_id)?.text||r.name;}
   const readings:Reading[]=[];
   const ny=.455+i*.085;
   for(let p=0;p<3;p++)readings.push(await read(.325,ny,.037,.045,'number',p));
   r.kills=vote(readings,t=>{const v=t.replace(/\s/g,'');return /^\d{1,3}$/.test(v)&&Number(v)<=100?String(Number(v)):'';});
   rows.push(r);
  }
  return {placement,rows};
 } finally {bitmap.close();}
}
async function hashFile(f:File){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');}
async function getMatches():Promise<Match[]>{
 const all:Match[]=[];for(let offset=0;;offset+=500){const {data,error}=await supabase.from('match_results').select('*').order('match_date',{ascending:false}).order('id').range(offset,offset+499);if(error)throw error;all.push(...((data??[]) as Match[]));if((data??[]).length<500)return all;}
}
export function MatchAnalysisPage(){
 const {isAuthorizedAdmin}=useAuth();
 const [params]=useSearchParams();
 const linkedId=params.get('tournament')||'';
 const [sessions,setSessions]=useState<Session[]>([]),[sessionId,setSessionId]=useState('');
 const selectedSession=sessions.find(s=>s.id===sessionId);
 const [players,setPlayers]=useState<Player[]>([]),[earnings,setEarnings]=useState<Earning[]>([]),[matches,setMatches]=useState<Match[]>([]);
 const [drafts,setDrafts]=useState<Draft[]>([]),[points,setPoints]=useState(DEFAULT_POINTS.map(String)),[label,setLabel]=useState(''),[earning,setEarning]=useState(''),[date,setDate]=useState(()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false),[progress,setProgress]=useState(''),[filter,setFilter]=useState('');
 const lock=useRef(false);
 async function refresh(){const [p,e,m]=await Promise.all([fetchPlayers(),fetchEarnings(),getMatches()]);const {data,error}=await supabase.from('match_sessions').select('*').order('created_at',{ascending:false});if(error)throw error;setSessions(data as Session[]);setPlayers(p);setEarnings(e);setMatches(m);setLoaded(true);}
 useEffect(()=>{refresh().catch(e=>toast.error(e.message||'Could not load match analysis'));},[]);
 useEffect(()=>{if(!loaded||!linkedId)return;setFilter(linkedId);const t=earnings.find(e=>e.id===linkedId);if(t){setEarning(t.id);setLabel(t.tournament_name||'Tournament '+t.earned_at.slice(0,10));setDate(new Date(t.earned_at).toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}));}},[loaded,linkedId,earnings]);
 const names=useMemo(()=>new Map(players.map(p=>[p.id,p.name])),[players]);
 const visible=matches.filter(m=>!filter||m.earning_id===filter||m.session_id===filter||(!m.earning_id&&!m.session_id&&m.tournament_label===filter));
 const groups=Array.from(new Map([...earnings.map(e=>[e.id,e.tournament_name||'Tournament '+e.earned_at.slice(0,10)] as [string,string]),...sessions.filter(s=>!s.earning_id).map(s=>[s.id,s.title+' · '+s.match_date] as [string,string]),...matches.filter(m=>!m.earning_id&&!m.session_id).map(m=>[m.tournament_label,m.tournament_label] as [string,string])]));
 const leaderboard=useMemo(()=>{
  const map=new Map<string,Stat&{matches:number}>();
  for(const m of visible)for(const s of m.player_stats){const a=map.get(s.player_id)||{player_id:s.player_id,kills:0,matches:0};a.kills+=s.kills;a.matches++;map.set(s.player_id,a);}
  return [...map.values()].sort((a,b)=>b.kills-a.kills||a.player_id.localeCompare(b.player_id));
 },[matches,filter]);
 function chooseSession(s:Session){
  if(drafts.length){toast.error('Save or remove unsaved screenshots before switching session');return;}
  setSessionId(s.id);setEarning(s.earning_id||'');setLabel(s.title);setDate(s.match_date);setFilter(s.earning_id||s.id);
 }
 async function createSession(){
  if(lock.current||!label.trim()||!date){toast.error('Enter tournament name and date first');return;}
  lock.current=true;setBusy(true);
  try{const {data,error}=await supabase.from('match_sessions').insert({title:label.trim(),match_date:date}).select('*').single();if(error)throw error;const s=data as Session;setSessions(old=>[s,...old]);setSessionId(s.id);setEarning('');setFilter(s.id);toast.success('Tournament session created');}catch(e){toast.error((e as Error).message);}finally{lock.current=false;setBusy(false);}
 }
 async function markAwaiting(s:Session){
  if(lock.current)return;lock.current=true;setBusy(true);
  try{const {data,error}=await supabase.from('match_sessions').update({status:'awaiting_results'}).eq('id',s.id).select('*').single();if(error)throw error;setSessions(old=>old.map(x=>x.id===s.id?data as Session:x));toast.success('Awaiting official results');}catch(e){toast.error((e as Error).message);}finally{lock.current=false;setBusy(false);}
 }
 async function upload(files:FileList|null){
  if(!files||lock.current||!loaded)return;lock.current=true;setBusy(true);
  let worker:OCRWorker|undefined;
  const known=new Set([...matches.map(m=>m.screenshot_hash),...drafts.map(d=>d.hash)]);
  try{for(const f of Array.from(files).slice(0,20)){
   if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>10*1024*1024){toast.error('Use JPG, PNG or WebP under 10 MB');continue;}
   const hash=await hashFile(f);if(known.has(hash)){toast.error('Duplicate screenshot: '+f.name);continue;}known.add(hash);
   let extracted:Pick<Draft,'placement'|'rows'>={placement:'',rows:Array.from({length:4},blank)};
   setProgress('Reading '+f.name);
   try{worker=worker||await (await loadOCR()).createWorker('eng');extracted=await readScreenshot(f,worker,players);}catch{toast.error('OCR unavailable; enter the screenshot values manually.');}
   setDrafts(d=>[...d,{hash,file:f.name,...extracted}]);
  }}catch(e){toast.error(e instanceof Error?e.message:'Upload failed');}finally{try{await worker?.terminate();}finally{lock.current=false;setBusy(false);setProgress('');}}
 }
 function edit(hash:string,index:number,patch:Partial<Row>){setDrafts(ds=>ds.map(d=>d.hash===hash?{...d,rows:d.rows.map((r,i)=>i===index?{...r,...patch}:r)}:d));}
 function score(d:Draft){const rank=int(d.placement,12);const pp=int(points[rank-1]||'',1000);if(!rank||!Number.isFinite(pp)||d.rows.some(r=>!Number.isFinite(int(r.kills,100))))return null;return d.rows.reduce((s,r)=>s+int(r.kills,100),0)+pp;}
 async function save(){
  if(lock.current||!loaded||!drafts.length)return;
  if(!earning&&!sessionId){toast.error('Create or select a tournament session first');return;}
  if(linkedId&&earning!==linkedId){toast.error('Linked tournament unavailable');return;}
  const title=label.trim();if(!title||!date||points.some(p=>!Number.isFinite(int(p,1000)))){toast.error('Enter tournament, date and valid scoring rules');return;}
  const payload=[];
  for(const d of drafts){
   const rank=int(d.placement,12);if(!rank){toast.error('Review placement for '+d.file);return;}
   const ids=new Set<string>();const stats:Stat[]=[];let guests=0;
   for(const r of d.rows){
    if(!r.reviewed){toast.error('Confirm the identity or guest status of every row');return;}
    const kills=int(r.kills,100);if(!Number.isFinite(kills)){toast.error('Confirm every player kill count');return;}
    if(!r.player_id){guests+=kills;continue;}
    if(ids.has(r.player_id)||!names.has(r.player_id)){toast.error('Duplicate or unknown registered player');return;}ids.add(r.player_id);
    const stat={player_id:r.player_id,kills};
    stats.push(stat);
   }
   if(!stats.length&&!d.rows.some(r=>r.name.trim()&&Number.isFinite(int(r.kills,100)))){toast.error('Enter match player rows');return;}
   payload.push({session_id:sessionId||null,earning_id:earning||null,tournament_label:title,match_date:date,screenshot_hash:d.hash,placement:rank,placement_points:int(points[rank-1],1000),guest_kills:guests,player_stats:stats,team_kills:guests+stats.reduce((s,r)=>s+r.kills,0)});
  }
  lock.current=true;setBusy(true);
  try{const {error}=await supabase.from('match_results').insert(payload);if(error)throw error;setDrafts([]);toast.success('Matches saved');await refresh();}catch(e){toast.error((e as Error).message||'Save failed');}finally{lock.current=false;setBusy(false);}
 }
 function report(){
  const rows=[['Tournament','Date','Placement','Kills','Guest kills','Placement points','Total points'],...visible.map(m=>[m.tournament_label,m.match_date,m.placement,m.team_kills,m.guest_kills,m.placement_points,m.total_points]),[],['Player','Matches','Kills'],...leaderboard.map(s=>[names.get(s.player_id)||s.player_id,s.matches,s.kills])];
  const csv=rows.map(r=>r.map(v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"').join(',')).join('\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='match-performance.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <div className="space-y-5"><Card className="arena-hero"><CardContent><h2 className="text-2xl font-bold text-amber-400">Match Analysis</h2><p className="text-sm text-zinc-300">Battle Royale • 1 point per kill • guest kills count for team only</p></CardContent></Card>
 <Card><CardContent className="space-y-3"><h3 className="font-bold text-amber-400">Tournament sessions</h3><p className="text-xs text-zinc-400">Record matches before the official result. Finalize only when the result is announced.</p>{sessions.filter(s=>!linkedId||s.earning_id===linkedId).map(s=><div key={s.id} className="space-y-2 rounded-lg border border-zinc-700 p-3"><div className="flex flex-wrap justify-between gap-2"><strong>{s.title} · {s.match_date}</strong><span className="text-amber-400">{s.status.replace(/_/g,' ')}</span></div><p className="text-sm">{matches.filter(m=>m.session_id===s.id).length} matches · {matches.filter(m=>m.session_id===s.id).reduce((n,m)=>n+m.total_points,0)} points</p><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy||Boolean(linkedId)} onClick={()=>chooseSession(s)}>{isAuthorizedAdmin?'Open / add matches':'View matches'}</Button>{isAuthorizedAdmin&&s.status==='in_progress'&&<Button variant="outline" disabled={busy} onClick={()=>markAwaiting(s)}>Awaiting results</Button>}{isAuthorizedAdmin&&!s.earning_id&&<Link className="rounded-lg bg-amber-400 px-3 py-2 text-sm font-semibold text-slate-950" to={'/add-earnings?session='+encodeURIComponent(s.id)}>Finalize victory / defeat</Link>}{s.earning_id&&<Link className="text-sm text-amber-400" to={'/match-analysis?tournament='+s.earning_id}>Completed tournament</Link>}</div></div>)}</CardContent></Card>
 {isAuthorizedAdmin&&<Card><CardContent className="space-y-4"><h3 className="font-bold">Import match screenshots</h3>{linkedId&&<p className="text-sm text-amber-400">Linked tournament · <Link to="/earnings" className="underline">Back to tournament history</Link></p>}<Label>Link tournament (optional)</Label><Select value={earning} onChange={e=>{setSessionId('');setEarning(e.target.value);setFilter(e.target.value);const t=earnings.find(x=>x.id===e.target.value);if(t){setLabel(t.tournament_name||'Tournament '+t.earned_at.slice(0,10));setDate(new Date(t.earned_at).toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}));}}} disabled={busy||Boolean(linkedId)||Boolean(sessionId)||drafts.length>0}><option value="">Standalone analysis</option>{earnings.map(e=><option key={e.id} value={e.id}>{e.tournament_name||'Tournament'} · {e.earned_at.slice(0,10)}</option>)}</Select><Label>Tournament name / group</Label><Input value={label} onChange={e=>setLabel(e.target.value)} disabled={busy||Boolean(selectedSession)}/><Label>Match date (IST)</Label><Input type="date" value={date} onChange={e=>setDate(e.target.value)} disabled={busy||Boolean(selectedSession)}/>{!linkedId&&!earning&&!sessionId&&<Button disabled={busy||!loaded} onClick={createSession}>Create pending tournament session</Button>}{sessionId&&<div className="flex flex-wrap items-center gap-2 text-sm text-amber-400">Session: {selectedSession?.title}<Button variant="outline" disabled={busy||drafts.length>0} onClick={()=>{setSessionId('');setEarning('');setLabel('');setFilter('');}}>Close session</Button></div>}
 <details><summary className="cursor-pointer text-amber-400">Customize placement points for this batch</summary><div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mt-3">{points.map((p,i)=><div key={i}><Label>#{i+1}</Label><Input type="number" min={0} max={1000} value={p} onChange={e=>setPoints(ps=>ps.map((x,j)=>i===j?e.target.value:x))} disabled={busy}/></div>)}</div><Button variant="outline" onClick={()=>setPoints(DEFAULT_POINTS.map(String))} disabled={busy}>Reset</Button></details>
 <Input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy||!loaded} onChange={e=>{void upload(e.target.files);e.target.value='';}}/><p className="text-xs text-zinc-400">{progress||'OCR v3 · Three recognition passes for placement and kills. Disagreements remain blank for review. Only registered-player kills are stored. Screenshots are processed locally; only their SHA-256 fingerprint and confirmed statistics are saved.'}</p>
 {drafts.map(d=><div key={d.hash} className="space-y-3 border border-zinc-700 p-3 rounded-lg"><div className="flex justify-between gap-2"><strong className="break-all">{d.file}</strong><Button variant="ghost" disabled={busy} onClick={()=>setDrafts(ds=>ds.filter(x=>x.hash!==d.hash))}>Remove</Button></div><Label>Placement</Label><Input type="number" min={1} max={12} value={d.placement} disabled={busy} onChange={e=>setDrafts(ds=>ds.map(x=>x.hash===d.hash?{...x,placement:e.target.value}:x))}/>
 {d.rows.map((r,i)=><div key={i} className="border-t border-zinc-700 pt-3 space-y-2"><Label>Screenshot IGN / row {i+1}</Label><Input value={r.name} disabled={busy} onChange={e=>edit(d.hash,i,{name:e.target.value,player_id:matchPlayer(e.target.value,players),reviewed:false})}/><Select value={r.player_id} disabled={busy} onChange={e=>edit(d.hash,i,{player_id:e.target.value,reviewed:false})}><option value="">Unmatched / guest (kills only)</option>{players.map(p=><option key={p.id} value={p.id}>{p.name} · {p.free_fire_ign||p.name}</option>)}</Select><label className="flex items-center gap-2 text-xs text-amber-400"><input type="checkbox" checked={r.reviewed} disabled={busy} onChange={e=>edit(d.hash,i,{reviewed:e.target.checked})}/> Confirm {r.player_id?names.get(r.player_id):"guest / no registered player"}</label><div><Label>Kills</Label><Input type="number" min={0} max={100} value={r.kills} disabled={busy} onChange={e=>edit(d.hash,i,{kills:e.target.value})}/></div></div>)}
 <p className="font-bold text-amber-400">Preview: {score(d)===null?'Incomplete — review kill counts and placement':score(d)+' points'}</p></div>)}
 {drafts.length>0&&<><p className="text-xl font-bold text-amber-400">Batch total: {drafts.some(d=>score(d)===null)?'Incomplete':drafts.reduce((s,d)=>s+(score(d)??0),0)+' points'}</p><Button disabled={busy||drafts.some(d=>score(d)===null||d.rows.some(r=>!r.reviewed))} onClick={save}>Confirm reviewed matches</Button></>}
 </CardContent></Card>}
 <Card><CardContent className="space-y-3"><Label>History / tournament filter</Label><Select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All tournaments</option>{groups.map(([id,name])=><option key={id} value={id}>{name}</option>)}</Select><div className="grid grid-cols-2 sm:grid-cols-4 gap-3">{[['Matches',visible.length],['Kills',visible.reduce((s,m)=>s+m.team_kills,0)],['Placement points',visible.reduce((s,m)=>s+m.placement_points,0)],['Total points',visible.reduce((s,m)=>s+m.total_points,0)]].map(([k,v])=><div key={k} className="bg-[#0b1018] p-3 rounded-lg"><p className="text-xs text-zinc-400">{k}</p><p className="text-xl font-bold text-amber-400">{v}</p></div>)}</div><Button variant="outline" onClick={report}>Download performance CSV</Button>
 <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr>{['Tournament','Date','Rank','Kills','Guest kills','Points'].map(v=><th key={v} className="p-2 text-left">{v}</th>)}</tr></thead><tbody>{visible.map(m=><tr key={m.id} className="border-t border-zinc-700"><td className="p-2">{m.tournament_label}</td><td>{m.match_date}</td><td>#{m.placement}</td><td>{m.team_kills}</td><td>{m.guest_kills}</td><td className="text-amber-400">{m.total_points}</td></tr>)}</tbody></table></div></CardContent></Card>
 <Card><CardContent><h3 className="font-bold text-amber-400">MVP leaderboard</h3><p className="text-xs text-zinc-400">Ranked by total kills; equal kills are tied. Registered players only.</p><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr>{['Player','Matches','Kills'].map(v=><th key={v} className="p-2 text-left">{v}</th>)}</tr></thead><tbody>{leaderboard.map(s=><tr key={s.player_id} className="border-t border-zinc-700"><td className="p-2">{s.kills===leaderboard[0]?.kills?'MVP · ':''}{names.get(s.player_id)||s.player_id}</td><td>{s.matches}</td><td>{s.kills}</td></tr>)}</tbody></table></div></CardContent></Card></div>;
}
