import { useEffect, useState, useId, useRef } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { evidenceURL } from '@/services/evidence';
export function EvidenceInput({label,onChange}:{label:string;onChange:(file:File|null)=>void}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [error,setError] = useState('');
  const [file,setFile] = useState<File|null>(null);
  const [preview,setPreview] = useState('');
  useEffect(()=>{if(!file){setPreview('');return;} const url=URL.createObjectURL(file);setPreview(url);return ()=>URL.revokeObjectURL(url);},[file]);
  return <div className="min-w-0 space-y-2 rounded-2xl border border-dashed border-slate-600 bg-slate-950/30 p-3">
    <label htmlFor={id} className="block text-sm font-medium text-zinc-200">{label}</label>
    <input ref={input} id={id} type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{
      const f=e.target.files?.[0]??null;
      if(f && (!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>10*1024*1024)){
        setError('Choose a JPEG, PNG or WebP image up to 10 MB.');e.target.value='';return;
      }
      setError('');setFile(f);onChange(f);
    }} className="sr-only" />
    {preview ? <><img src={preview} alt={label} className="max-h-48 w-full object-contain rounded-xl bg-zinc-950" /><div className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-xs text-zinc-400">{file?.name}</span><button type="button" aria-label="Remove selected image" onClick={()=>{setFile(null);onChange(null);setError('');if(input.current)input.current.value='';}} className="rounded-lg p-2 text-zinc-300 hover:bg-zinc-800"><X className="h-4 w-4"/></button></div></> : <button type="button" onClick={()=>input.current?.click()} className="flex min-h-24 w-full flex-col items-center justify-center gap-2 rounded-xl text-sm text-amber-300 hover:bg-slate-800"><ImagePlus className="h-6 w-6"/>Choose image</button>}
    {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
    <p className="text-xs text-zinc-400">JPEG, PNG or WebP · up to 10 MB</p>
  </div>;
}
export function EvidenceImage({path,label}:{path:string;label:string}) {
  const [url,setURL] = useState('');
  const [failed,setFailed] = useState(false);
  useEffect(()=>{let alive=true;setURL('');setFailed(false);evidenceURL(path).then(u=>{if(alive)setURL(u);}).catch(()=>{if(alive)setFailed(true);});return()=>{alive=false;};},[path]);
  return <div className="space-y-1 text-xs text-zinc-300"><p>{label}</p>{failed ? <p>Image unavailable.</p> : url ? <a href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={label} className="max-h-72 w-full object-contain rounded-lg bg-zinc-950" /></a> : <p>Loading image…</p>}</div>;
}
