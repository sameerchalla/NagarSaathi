-- ==============================================================================
-- NagarSaathi Migration 14: Remediate RLS Active/Zone Enforcement, Audit & Zone RPC
-- Authoritative Source: Remediation Blueprint (R1-R5, Security Hardening)
-- Forward-only migration:
--   1. Enforce public.is_current_user_active() across categories, zones,
--      contractor_profiles, contractor_bids, status_history,
--      grievance_upload_reservations, grievance_evidence, and storage.objects.
--   2. Enforce staff_zone_assignments scoping for staff on contractor_bids,
--      status_history, grievance_evidence, storage.objects, and
--      public.get_assigned_contractor_name().
--   3. Add bids_admin_decide policy on public.contractor_bids.
--   4. Harden public.admin_get_metrics() and public.get_assigned_contractor_name()
--      with active-status and zone checks (preserving set search_path = '').
--   5. Tighten account_audit_insert_authorized on public.account_management_audit.
--   6. Add atomic SECURITY DEFINER RPC public.update_officer_jurisdictions().
-- ==============================================================================

-- 1. Reference Data: public.categories & public.zones
drop policy if exists categories_read_all on public.categories;
create policy categories_read_all on public.categories
  for select using (
    auth.uid() is not null
    and public.is_current_user_active()
  );

drop policy if exists zones_read_all on public.zones;
create policy zones_read_all on public.zones
  for select using (
    auth.uid() is not null
    and public.is_current_user_active()
  );

-- 2. public.contractor_profiles
drop policy if exists profiles_owner_select on public.contractor_profiles;
create policy profiles_owner_select on public.contractor_profiles
  for select using (
    id = auth.uid()
    and public.is_current_user_active()
  );

drop policy if exists profiles_owner_insert on public.contractor_profiles;
create policy profiles_owner_insert on public.contractor_profiles
  for insert with check (
    id = auth.uid()
    and public.current_user_role() = 'contractor'
    and public.is_current_user_active()
    and status = 'pending'
    and approved_by is null
    and approved_at is null
  );

drop policy if exists profiles_owner_resubmit on public.contractor_profiles;
create policy profiles_owner_resubmit on public.contractor_profiles
  for update using (
    id = auth.uid()
    and public.is_current_user_active()
    and status in ('pending', 'rejected')
  )
  with check (
    id = auth.uid()
    and public.is_current_user_active()
    and status = 'pending'
    and approved_by is null
    and approved_at is null
  );

drop policy if exists profiles_staff_select_approved on public.contractor_profiles;
create policy profiles_staff_select_approved on public.contractor_profiles
  for select using (
    public.current_user_role() = 'staff'
    and public.is_current_user_active()
    and status = 'approved'
  );

drop policy if exists profiles_admin_all on public.contractor_profiles;
create policy profiles_admin_all on public.contractor_profiles
  for all using (
    public.current_user_role() = 'admin'
    and public.is_current_user_active()
  )
  with check (
    public.current_user_role() = 'admin'
    and public.is_current_user_active()
  );

-- 3. public.contractor_bids
drop policy if exists bids_contractor_select on public.contractor_bids;
create policy bids_contractor_select on public.contractor_bids
  for select using (
    contractor_id = auth.uid()
    and public.is_current_user_active()
  );

drop policy if exists bids_contractor_insert on public.contractor_bids;
create policy bids_contractor_insert on public.contractor_bids
  for insert with check (
    contractor_id = auth.uid()
    and public.is_current_user_active()
    and status = 'submitted'
    and exists (
      select 1 from public.contractor_profiles p
      where p.id = auth.uid() and p.status = 'approved'
    )
    and exists (
      select 1 from public.grievances g
      where g.id = grievance_id and g.status = 'triaged'
    )
  );

drop policy if exists bids_staff_select on public.contractor_bids;
create policy bids_staff_select on public.contractor_bids
  for select using (
    public.current_user_role() = 'staff'
    and public.is_current_user_active()
    and exists (
      select 1 from public.grievances g
      join public.staff_zone_assignments sza on sza.zone = g.zone
      where g.id = contractor_bids.grievance_id
        and sza.user_id = auth.uid()
    )
  );

drop policy if exists bids_staff_decide on public.contractor_bids;
create policy bids_staff_decide on public.contractor_bids
  for update using (
    public.current_user_role() = 'staff'
    and public.is_current_user_active()
    and exists (
      select 1 from public.grievances g
      join public.staff_zone_assignments sza on sza.zone = g.zone
      where g.id = contractor_bids.grievance_id
        and sza.user_id = auth.uid()
    )
  )
  with check (
    public.current_user_role() = 'staff'
    and public.is_current_user_active()
    and status in ('awarded', 'rejected')
    and exists (
      select 1 from public.grievances g
      join public.staff_zone_assignments sza on sza.zone = g.zone
      where g.id = contractor_bids.grievance_id
        and sza.user_id = auth.uid()
    )
  );

drop policy if exists bids_admin_select on public.contractor_bids;
create policy bids_admin_select on public.contractor_bids
  for select using (
    public.current_user_role() = 'admin'
    and public.is_current_user_active()
  );

drop policy if exists bids_admin_decide on public.contractor_bids;
create policy bids_admin_decide on public.contractor_bids
  for update using (
    public.current_user_role() = 'admin'
    and public.is_current_user_active()
  )
  with check (
    public.current_user_role() = 'admin'
    and public.is_current_user_active()
    and status in ('awarded', 'rejected')
  );

-- 4. public.status_history
drop policy if exists history_citizen_select on public.status_history;
create policy history_citizen_select on public.status_history
  for select using (
    public.is_current_user_active()
    and exists (
      select 1 from public.grievances g
      where g.id = grievance_id and g.citizen_id = auth.uid()
    )
  );

drop policy if exists history_contractor_select on public.status_history;
create policy history_contractor_select on public.status_history
  for select using (
    public.is_current_user_active()
    and exists (
      select 1 from public.grievances g
      where g.id = grievance_id and g.assigned_contractor_id = auth.uid()
    )
  );

drop policy if exists history_staff_admin_select on public.status_history;
create policy history_staff_admin_select on public.status_history
  for select using (
    public.is_current_user_active()
    and (
      public.current_user_role() = 'admin'
      or (
        public.current_user_role() = 'staff'
        and exists (
          select 1 from public.grievances g
          join public.staff_zone_assignments sza on sza.zone = g.zone
          where g.id = status_history.grievance_id
            and sza.user_id = auth.uid()
        )
      )
    )
  );

drop policy if exists history_insert_actors on public.status_history;
create policy history_insert_actors on public.status_history
  for insert with check (
    updated_by = auth.uid()
    and public.is_current_user_active()
    and (
      (
        public.current_user_role() = 'citizen'
        and status = 'filed'
        and exists (
          select 1 from public.grievances g
          where g.id = grievance_id and g.citizen_id = auth.uid()
        )
      )
      or (
        public.current_user_role() = 'staff'
        and status in ('triaged', 'assigned')
        and exists (
          select 1 from public.grievances g
          join public.staff_zone_assignments sza on sza.zone = g.zone
          where g.id = grievance_id
            and sza.user_id = auth.uid()
        )
      )
      or (
        public.current_user_role() = 'contractor'
        and status in ('in_progress', 'resolved')
        and exists (
          select 1 from public.grievances g
          where g.id = grievance_id and g.assigned_contractor_id = auth.uid()
        )
      )
    )
  );

-- 5. public.grievance_upload_reservations
drop policy if exists reservations_select_own on public.grievance_upload_reservations;
create policy reservations_select_own on public.grievance_upload_reservations
  for select using (
    citizen_id = auth.uid()
    and public.is_current_user_active()
  );

drop policy if exists reservations_insert_own on public.grievance_upload_reservations;
create policy reservations_insert_own on public.grievance_upload_reservations
  for insert with check (
    citizen_id = auth.uid()
    and public.current_user_role() = 'citizen'
    and public.is_current_user_active()
  );

drop policy if exists reservations_delete_own on public.grievance_upload_reservations;
create policy reservations_delete_own on public.grievance_upload_reservations
  for delete using (
    citizen_id = auth.uid()
    and public.is_current_user_active()
  );

-- 6. public.grievance_evidence
drop policy if exists evidence_select_scoped on public.grievance_evidence;
create policy evidence_select_scoped on public.grievance_evidence
  for select using (
    public.is_current_user_active()
    and exists (
      select 1 from public.grievances g
      where g.id = grievance_id
        and (
          public.current_user_role() = 'admin'
          or (
            public.current_user_role() = 'staff'
            and exists (
              select 1 from public.staff_zone_assignments sza
              where sza.user_id = auth.uid()
                and sza.zone = g.zone
            )
          )
          or g.citizen_id = auth.uid()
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
  );

drop policy if exists evidence_insert_citizen on public.grievance_evidence;
create policy evidence_insert_citizen on public.grievance_evidence
  for insert with check (
    uploader_id = auth.uid()
    and public.is_current_user_active()
    and evidence_type = 'intake'
    and exists (
      select 1 from public.grievances g
      where g.id = grievance_id
        and g.citizen_id = auth.uid()
    )
  );

drop policy if exists evidence_insert_contractor on public.grievance_evidence;
create policy evidence_insert_contractor on public.grievance_evidence
  for insert with check (
    uploader_id = auth.uid()
    and public.is_current_user_active()
    and evidence_type in ('fix_before', 'fix_after')
    and exists (
      select 1 from public.grievances g
      where g.id = grievance_id
        and g.assigned_contractor_id = auth.uid()
        and g.status in ('assigned', 'in_progress')
    )
  );

-- 7. storage.objects
drop policy if exists gp_citizen_insert on storage.objects;
create policy gp_citizen_insert on storage.objects
  for insert with check (
    bucket_id = 'grievance-photos'
    and public.is_current_user_active()
    and (storage.foldername(name))[1] = 'grievances'
    and (
      exists (
        select 1 from public.grievances g
        where g.id::text = (storage.foldername(name))[2]
          and g.citizen_id = auth.uid()
      )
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
    and public.is_current_user_active()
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
    and public.is_current_user_active()
    and exists (
      select 1 from public.grievances g
      where g.id::text = (storage.foldername(name))[2]
    )
    and (
      public.current_user_role() = 'admin'
      or (
        public.current_user_role() = 'staff'
        and exists (
          select 1 from public.grievances g
          join public.staff_zone_assignments sza on sza.zone = g.zone
          where g.id::text = (storage.foldername(name))[2]
            and sza.user_id = auth.uid()
        )
      )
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

drop policy if exists fp_contractor_insert on storage.objects;
create policy fp_contractor_insert on storage.objects
  for insert with check (
    bucket_id = 'fix-photos'
    and public.is_current_user_active()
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
    and public.is_current_user_active()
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
    and public.is_current_user_active()
    and (
      public.current_user_role() = 'admin'
      or (
        public.current_user_role() = 'staff'
        and exists (
          select 1 from public.grievances g
          join public.staff_zone_assignments sza on sza.zone = g.zone
          where g.id::text = (storage.foldername(name))[2]
            and sza.user_id = auth.uid()
        )
      )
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

-- 8. RPC Hardening: admin_get_metrics & get_assigned_contractor_name
create or replace function public.admin_get_metrics()
returns setof public.v_grievance_metrics
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if coalesce(public.current_user_role()::text, '') <> 'admin' then
    raise exception 'unauthorized: admin role required' using errcode = '42501';
  end if;

  if not public.is_current_user_active() then
    raise exception 'unauthorized: account is not active' using errcode = '42501';
  end if;

  return query select * from public.v_grievance_metrics;
end;
$$;

revoke execute on function public.admin_get_metrics() from public, anon;
grant execute on function public.admin_get_metrics() to authenticated;

create or replace function public.get_assigned_contractor_name(p_grievance_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_business_name text;
  v_caller_uid uuid;
  v_caller_role text;
begin
  v_caller_uid := auth.uid();
  if v_caller_uid is null then
    return null;
  end if;

  if not public.is_current_user_active() then
    return null;
  end if;

  v_caller_role := coalesce(public.current_user_role()::text, '');

  -- Validate caller has authorized relationship to this grievance
  if not exists (
    select 1 from public.grievances g
    where g.id = p_grievance_id
      and (
        g.citizen_id = v_caller_uid
        or g.assigned_contractor_id = v_caller_uid
        or v_caller_role = 'admin'
        or (
          v_caller_role = 'staff'
          and exists (
            select 1 from public.staff_zone_assignments sza
            where sza.user_id = v_caller_uid
              and sza.zone = g.zone
          )
        )
      )
  ) then
    return null;
  end if;

  select cp.business_name into v_business_name
  from public.grievances g
  join public.contractor_profiles cp on cp.id = g.assigned_contractor_id
  where g.id = p_grievance_id;

  return v_business_name;
end;
$$;

revoke execute on function public.get_assigned_contractor_name(uuid) from public, anon;
grant execute on function public.get_assigned_contractor_name(uuid) to authenticated;

-- 9. Tighten Audit Insert Policy on public.account_management_audit
drop policy if exists account_audit_insert_authorized on public.account_management_audit;
create policy account_audit_insert_authorized on public.account_management_audit
  for insert with check (
    (
      public.current_user_role() = 'admin'
      and public.is_current_user_active()
      and actor_id = auth.uid()
    )
    or (
      action = 'first_login_completed'
      and actor_id = auth.uid()
      and target_user_id = auth.uid()
      and exists (
        select 1 from public.users u
        where u.id = auth.uid()
          and u.status <> 'suspended'
          and (u.status = 'pending_first_login' or u.must_change_password = true)
      )
    )
  );

-- 10. Atomic Officer Jurisdiction Update RPC
create or replace function public.update_officer_jurisdictions(
  p_user_id uuid,
  p_zones text[],
  p_assigned_by uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_service_role boolean;
  v_target_user record;
  v_requested_zones text[];
  v_invalid_zones text[];
  v_existing_zones text[];
  v_added_zones text[];
  v_removed_zones text[];
begin
  v_is_service_role := coalesce(pg_catalog.current_setting('request.jwt.claim.role', true), '') = 'service_role';

  if not v_is_service_role then
    if coalesce(public.current_user_role()::text, '') <> 'admin' or not public.is_current_user_active() then
      raise exception 'unauthorized: active admin or service_role required' using errcode = '42501';
    end if;
  end if;

  -- Lock target user row to serialize concurrent jurisdiction updates
  select id, role into v_target_user
  from public.users
  where id = p_user_id
  for update;

  if not found then
    raise exception 'user_not_found: %', p_user_id using errcode = 'P0002';
  end if;

  if v_target_user.role <> 'staff' then
    raise exception 'invalid_target_role: jurisdiction assignments apply only to staff officers' using errcode = 'P0001';
  end if;

  -- Deduplicate requested zones
  select coalesce(pg_catalog.array_agg(distinct pg_catalog.btrim(z) order by pg_catalog.btrim(z)), '{}'::text[])
  into v_requested_zones
  from pg_catalog.unnest(coalesce(p_zones, '{}'::text[])) as z
  where z is not null;

  -- Validate every requested zone exists in public.zones BEFORE mutating existing rows
  select pg_catalog.array_agg(rz order by rz)
  into v_invalid_zones
  from pg_catalog.unnest(v_requested_zones) as rz
  where not exists (
    select 1 from public.zones zn where zn.name = rz
  );

  if coalesce(pg_catalog.array_length(v_invalid_zones, 1), 0) > 0 then
    raise exception 'invalid_zone: unknown municipal zone(s): %', pg_catalog.array_to_string(v_invalid_zones, ', ') using errcode = 'P0001';
  end if;

  -- Compute diff against current assignments
  select coalesce(pg_catalog.array_agg(sza.zone order by sza.zone), '{}'::text[])
  into v_existing_zones
  from public.staff_zone_assignments sza
  where sza.user_id = p_user_id;

  select coalesce(pg_catalog.array_agg(rz order by rz), '{}'::text[])
  into v_added_zones
  from pg_catalog.unnest(v_requested_zones) as rz
  where not (rz = any(v_existing_zones));

  select coalesce(pg_catalog.array_agg(ez order by ez), '{}'::text[])
  into v_removed_zones
  from pg_catalog.unnest(v_existing_zones) as ez
  where not (ez = any(v_requested_zones));

  -- Atomically apply delta inside single transaction
  if coalesce(pg_catalog.array_length(v_removed_zones, 1), 0) > 0 then
    delete from public.staff_zone_assignments
    where user_id = p_user_id
      and zone = any(v_removed_zones);
  end if;

  if coalesce(pg_catalog.array_length(v_added_zones, 1), 0) > 0 then
    insert into public.staff_zone_assignments (user_id, zone, assigned_by)
    select p_user_id, az, coalesce(p_assigned_by, auth.uid())
    from pg_catalog.unnest(v_added_zones) as az
    on conflict (user_id, zone) do nothing;
  end if;

  return pg_catalog.jsonb_build_object(
    'success', true,
    'valid_zones', v_requested_zones,
    'added_zones', v_added_zones,
    'removed_zones', v_removed_zones
  );
end;
$$;

revoke execute on function public.update_officer_jurisdictions(uuid, text[], uuid) from public, anon;
grant execute on function public.update_officer_jurisdictions(uuid, text[], uuid) to authenticated, service_role;
