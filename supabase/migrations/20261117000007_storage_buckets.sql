-- ==============================================================================
-- NagarSaathi Migration 07: Storage Buckets and Scoped Storage RLS Policies
-- Authoritative Source: architecture.md §3.1
-- Buckets: grievance-photos (private, max 5MB), fix-photos (private, max 5MB)
-- Allowed MIME: image/webp, image/jpeg, image/png
-- ==============================================================================

-- 1. Create Private Storage Buckets
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('grievance-photos', 'grievance-photos', false, 5242880, array['image/webp', 'image/jpeg', 'image/png']),
  ('fix-photos', 'fix-photos', false, 5242880, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ==============================================================================
-- 2. Policies: grievance-photos
-- Path convention: grievances/{grievance_id}/{uuid}.{ext}
-- Secure intake staging: requires ownership of grievance or active upload reservation
-- ==============================================================================
drop policy if exists gp_citizen_insert on storage.objects;
create policy gp_citizen_insert on storage.objects
  for insert with check (
    bucket_id = 'grievance-photos'
    and (storage.foldername(name))[1] = 'grievances'
    and (
      -- Case 1: Grievance row exists in database and citizen owns it
      exists (
        select 1 from public.grievances g
        where g.id::text = (storage.foldername(name))[2]
          and g.citizen_id = auth.uid()
      )
      -- Case 2: Citizen holds an active, unexpired, unconsumed reservation for this exact pre-generated UUID
      or exists (
        select 1 from public.grievance_upload_reservations r
        where r.id::text = (storage.foldername(name))[2]
          and r.citizen_id = auth.uid()
          and r.expires_at > now()
          and r.consumed_at is null
      )
    )
  );

drop policy if exists gp_citizen_delete on storage.objects;
create policy gp_citizen_delete on storage.objects
  for delete using (
    bucket_id = 'grievance-photos'
    and (storage.foldername(name))[1] = 'grievances'
    and (
      exists (
        select 1 from public.grievances g
        where g.id::text = (storage.foldername(name))[2]
          and g.citizen_id = auth.uid()
          and g.status = 'filed'
      )
      or exists (
        select 1 from public.grievance_upload_reservations r
        where r.id::text = (storage.foldername(name))[2]
          and r.citizen_id = auth.uid()
          and r.consumed_at is null
      )
    )
  );

drop policy if exists gp_read_scoped on storage.objects;
create policy gp_read_scoped on storage.objects
  for select using (
    bucket_id = 'grievance-photos'
    and exists (
      select 1 from public.grievances g
      where g.id::text = (storage.foldername(name))[2]
    )
    and (
      public.current_user_role() in ('staff', 'admin')
      or exists (
        select 1 from public.grievances g
        where g.id::text = (storage.foldername(name))[2]
          and (
            g.citizen_id = auth.uid()
            or g.assigned_contractor_id = auth.uid()
            or (
              g.status = 'triaged'
              and exists (
                select 1 from public.contractor_profiles p
                where p.id = auth.uid()
                  and p.status = 'approved'
                  and p.trade_category_id = g.category_id
                  and g.zone = any (p.preferred_zones)
              )
            )
          )
      )
    )
  );

-- ==============================================================================
-- 3. Policies: fix-photos
-- Path convention: fixes/{grievance_id}/(before|after)/{uuid}.{ext}
-- ==============================================================================
drop policy if exists fp_contractor_insert on storage.objects;
create policy fp_contractor_insert on storage.objects
  for insert with check (
    bucket_id = 'fix-photos'
    and (storage.foldername(name))[1] = 'fixes'
    and (storage.foldername(name))[3] in ('before', 'after')
    and exists (
      select 1 from public.grievances g
      where g.id::text = (storage.foldername(name))[2]
        and g.assigned_contractor_id = auth.uid()
        and g.status in ('assigned', 'in_progress')
    )
  );

drop policy if exists fp_contractor_delete on storage.objects;
create policy fp_contractor_delete on storage.objects
  for delete using (
    bucket_id = 'fix-photos'
    and (storage.foldername(name))[1] = 'fixes'
    and exists (
      select 1 from public.grievances g
      where g.id::text = (storage.foldername(name))[2]
        and g.assigned_contractor_id = auth.uid()
        and g.status in ('assigned', 'in_progress')
    )
  );

drop policy if exists fp_read_scoped on storage.objects;
create policy fp_read_scoped on storage.objects
  for select using (
    bucket_id = 'fix-photos'
    and (
      public.current_user_role() in ('staff', 'admin')
      or exists (
        select 1 from public.grievances g
        where g.id::text = (storage.foldername(name))[2]
          and (
            g.citizen_id = auth.uid()
            or g.assigned_contractor_id = auth.uid()
          )
      )
    )
  );
