-- Attachment audio: each passage of a file's extracted text, kept after it is
-- first read aloud so listening again neither waits for the provider nor pays
-- it twice.
--
-- Path convention: <user_id>/<attachment_id>/<passage index>.mp3. An
-- attachment's text is extracted once at upload and never rewritten, so the
-- index is stable. The attachment sweep removes the folder of an attachment
-- that no longer exists.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachment-audio', 'attachment-audio', false, 10485760, array['audio/mpeg'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "attachment_audio_objects_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'attachment-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "attachment_audio_objects_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'attachment-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "attachment_audio_objects_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'attachment-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
