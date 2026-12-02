-- Upsert on storage needs SELECT on the owner's own objects. Public reads go
-- through the public bucket URL, so this stays owner-only.
create policy "poster owner select" on storage.objects for select to authenticated
  using (bucket_id = 'posters' and (storage.foldername(name))[1] = (select auth.uid())::text);
