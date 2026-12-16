import { supabase } from '@/lib/supabase';
const bucket = 'tournament-evidence';
const extensions: Record<string,string> = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
export async function uploadEvidence(file: File): Promise<string> {
  const ext = extensions[file.type];
  if (!ext || file.size < 1 || file.size > 10 * 1024 * 1024) throw new Error('Choose a JPEG, PNG or WebP image up to 10 MB.');
  const {data,error} = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('Authentication required');
  const path = data.user.id + '/' + crypto.randomUUID() + '.' + ext;
  const response = await supabase.storage.from(bucket).upload(path,file,{contentType:file.type,upsert:false});
  if(response.error) throw new Error(response.error.message);
  return path;
}
export async function evidenceURL(path: string): Promise<string> {
  const {data,error} = await supabase.storage.from(bucket).createSignedUrl(path,300);
  if(error) throw new Error(error.message);
  return data.signedUrl;
}
