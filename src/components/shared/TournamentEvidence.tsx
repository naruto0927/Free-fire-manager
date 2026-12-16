import { useEffect, useState } from 'react';
import { evidenceURL } from '@/services/evidence';
export function EvidenceInput({label,onChange}:{label:string;onChange:(file:File|null)=>void}) {
  const [file,setFile] = useState<File|null>(null);
  const [preview,setPreview] = useState('');
  useEffect(()=>{if(!file){setPreview('');return;} const url=URL.createObjectURL(file);setPreview(url);return ()=>URL.revokeObjectURL(url);},[file]);
  return <label className="block space-y-2 text-xs text-zinc-300">{label}
    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const f=e.target.files?.[0]??null;setFile(f);onChange(f);}} className="block w-full text-xs" />
    {preview && <img src={preview} alt={label} className="max-h-48 w-full object-contain rounded-lg bg-zinc-950" />}
    <span className="block text-zinc-500">JPEG, PNG or WebP; max 10 MB.</span>
  </label>;
}
export function EvidenceImage({path,label}:{path:string;label:string}) {
  const [url,setURL] = useState('');
  const [failed,setFailed] = useState(false);
  useEffect(()=>{let alive=true;setURL('');setFailed(false);evidenceURL(path).then(u=>{if(alive)setURL(u);}).catch(()=>{if(alive)setFailed(true);});return()=>{alive=false;};},[path]);
  return <div className="space-y-1 text-xs text-zinc-300"><p>{label}</p>{failed ? <p>Image unavailable.</p> : url ? <a href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={label} className="max-h-72 w-full object-contain rounded-lg bg-zinc-950" /></a> : <p>Loading image…</p>}</div>;
}
