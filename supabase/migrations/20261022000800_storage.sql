-- =============================================================================
-- Migration 8 of 8: Supabase Storage buckets and policies (spec section 3: images in Storage).
--
-- Two buckets only:
--   public-media      PUBLIC. Trip photos, brand/content images. Anyone can fetch an object
--                     by its URL, but visitors cannot LIST the bucket (no SELECT policy for anon).
--                     Upload: owner anywhere; staff only under the "trips/" folder.
--   payment-receipts  PRIVATE. Payment receipt images/PDFs. No public read or list. Only staff
--                     and owner can read/upload; only the owner can replace or delete.
--                     The app serves receipts with short-lived signed URLs (step 4).
-- Object path convention: public-media/trips/<trip_id>/<file>, payment-receipts/<booking_id>/<file>.
--
-- Run this in the Supabase SQL editor (it needs the storage schema that Supabase provides).
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('public-media', 'public-media', true, 5242880,
    array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('payment-receipts', 'payment-receipts', false, 5242880,
    array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- public-media policies (no anon policy: public URLs work without one; listing is not allowed)
-- ---------------------------------------------------------------------------
drop policy if exists public_media_staff_select on storage.objects;
create policy public_media_staff_select on storage.objects
  for select to authenticated
  using (bucket_id = 'public-media' and public.is_staff());

drop policy if exists public_media_staff_insert_trips on storage.objects;
create policy public_media_staff_insert_trips on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'public-media'
    and public.is_staff()
    and (storage.foldername(name))[1] = 'trips'
  );

drop policy if exists public_media_staff_update_trips on storage.objects;
create policy public_media_staff_update_trips on storage.objects
  for update to authenticated
  using (
    bucket_id = 'public-media'
    and public.is_staff()
    and (storage.foldername(name))[1] = 'trips'
  )
  with check (
    bucket_id = 'public-media'
    and public.is_staff()
    and (storage.foldername(name))[1] = 'trips'
  );

drop policy if exists public_media_staff_delete_trips on storage.objects;
create policy public_media_staff_delete_trips on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'public-media'
    and public.is_staff()
    and (storage.foldername(name))[1] = 'trips'
  );

drop policy if exists public_media_owner_all on storage.objects;
create policy public_media_owner_all on storage.objects
  for all to authenticated
  using (bucket_id = 'public-media' and public.is_owner())
  with check (bucket_id = 'public-media' and public.is_owner());

-- ---------------------------------------------------------------------------
-- payment-receipts policies (private)
-- ---------------------------------------------------------------------------
drop policy if exists payment_receipts_staff_select on storage.objects;
create policy payment_receipts_staff_select on storage.objects
  for select to authenticated
  using (bucket_id = 'payment-receipts' and public.is_staff());

drop policy if exists payment_receipts_staff_insert on storage.objects;
create policy payment_receipts_staff_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'payment-receipts' and public.is_staff());

drop policy if exists payment_receipts_owner_all on storage.objects;
create policy payment_receipts_owner_all on storage.objects
  for all to authenticated
  using (bucket_id = 'payment-receipts' and public.is_owner())
  with check (bucket_id = 'payment-receipts' and public.is_owner());
