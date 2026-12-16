BEGIN;
INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES ('tournament-evidence','tournament-evidence',false,10485760,ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO NOTHING;
CREATE POLICY tournament_evidence_read ON storage.objects FOR SELECT TO authenticated
USING (bucket_id='tournament-evidence' AND (public.is_authorized_admin() OR private.is_authorized_viewer()));
CREATE POLICY tournament_evidence_insert ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id='tournament-evidence' AND public.is_authorized_admin() AND (storage.foldername(name))[1]=auth.uid()::text);
-- Immutable object names; replacements upload new objects, retaining original evidence.
COMMIT;
