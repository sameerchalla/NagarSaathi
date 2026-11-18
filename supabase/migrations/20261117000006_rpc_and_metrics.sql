-- ==============================================================================
-- NagarSaathi Migration 06: Metrics View, Detail View, and Atomic Business RPC Functions
-- Authoritative Source: architecture.md §2.5, §3, §4
-- Hardened: Explicit search_path = '', NULL-safe role checks, explicit permissions
-- ==============================================================================

-- ==============================================================================
-- 1. Metrics View (Admin Observability)
-- Source: architecture.md §2.5
-- ==============================================================================
create or replace view public.v_grievance_metrics as
select
  count(*) filter (where status = 'filed')       as filed_count,
  count(*) filter (where status = 'triaged')     as triaged_count,
  count(*) filter (where status = 'assigned')    as assigned_count,
  count(*) filter (where status = 'in_progress') as in_progress_count,
  count(*) filter (where status = 'resolved')    as resolved_count,
  avg(resolved.ts - g.created_at) filter (where resolved.ts is not null)
    as avg_resolution_interval,
  count(*) filter (
    where status <> 'resolved'
      and pg_catalog.now() > g.created_at + case g.priority
            when 'critical' then interval '12 hours'
            when 'high'     then interval '24 hours'
            when 'medium'   then interval '48 hours'
            else interval '72 hours' end
  ) as overdue_count
from public.grievances g
left join lateral (
  select min(h."timestamp") as ts
  from public.status_history h
  where h.grievance_id = g.id and h.status = 'resolved'
) resolved on true;

-- Restrict direct view access: accessible only via security definer admin RPC or service-role
revoke select on public.v_grievance_metrics from public, anon, authenticated;

-- ==============================================================================
-- 2. Detail View with Before/After Evidence Projection (RLS Security Invoker)
-- Projects relational evidence and closing notes to domain structure without altering canonical tables.
-- ==============================================================================
create or replace view public.v_grievances_detail with (security_invoker = true) as
select
  g.id,
  g.citizen_id,
  g.category_id,
  g.zone,
  g.description,
  g.photos_url,
  g.status,
  g.priority,
  g.assigned_contractor_id,
  g.created_at,
  g.updated_at,
  coalesce(
    (select pg_catalog.array_agg(ge.file_path order by ge.created_at asc)
     from public.grievance_evidence ge
     where ge.grievance_id = g.id and ge.evidence_type = 'fix_before'),
    '{}'
  ) as before_photos_url,
  coalesce(
    (select pg_catalog.array_agg(ge.file_path order by ge.created_at asc)
     from public.grievance_evidence ge
     where ge.grievance_id = g.id and ge.evidence_type = 'fix_after'),
    '{}'
  ) as after_photos_url,
  (select sh.notes
   from public.status_history sh
   where sh.grievance_id = g.id and sh.status = 'resolved'
   order by sh."timestamp" desc limit 1) as closing_notes
from public.grievances g;

-- View is accessible strictly to authenticated users according to underlying table RLS policies
revoke select on public.v_grievances_detail from public, anon;
grant select on public.v_grievances_detail to authenticated;

-- ==============================================================================
-- 3. Admin Get Metrics RPC
-- NULL-safe role check: Unauthenticated / anon callers cannot pass.
-- Source: architecture.md §2.5
-- ==============================================================================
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

  return query select * from public.v_grievance_metrics;
end;
$$;

-- ==============================================================================
-- 4. Atomic Bid Award RPC
-- Concurrency-safe: pessimistic lock (`select ... for update` on grievance).
-- NULL-safe role check: Staff or Admin required; unauthenticated/anon callers rejected.
-- Guarantees:
--   1. Winning bid -> 'awarded'
--   2. Sibling submitted bids -> 'rejected'
--   3. Grievance -> 'assigned' + assigned_contractor_id
--   4. Immutable status_history row appended
-- Source: architecture.md §4 (awardBid)
-- ==============================================================================
create or replace function public.award_bid(p_bid_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bid record;
  v_grievance record;
  v_caller_role text;
begin
  v_caller_role := coalesce(public.current_user_role()::text, '');
  if v_caller_role not in ('staff', 'admin') then
    raise exception 'unauthorized: staff or admin role required to award bids' using errcode = '42501';
  end if;

  -- 1. Fetch target bid
  select * into v_bid
  from public.contractor_bids
  where id = p_bid_id;

  if not found then
    raise exception 'bid_not_found: %', p_bid_id using errcode = 'P0002';
  end if;

  if v_bid.status <> 'submitted' then
    raise exception 'invalid_bid_status: bid is already %', v_bid.status using errcode = 'P0001';
  end if;

  -- 2. Pessimistic lock on grievance to prevent race condition across multiple staff
  select * into v_grievance
  from public.grievances
  where id = v_bid.grievance_id
  for update;

  if not found then
    raise exception 'grievance_not_found: %', v_bid.grievance_id using errcode = 'P0002';
  end if;

  if v_grievance.status <> 'triaged' then
    raise exception 'conflict_already_decided: grievance status is % (expected triaged)', v_grievance.status using errcode = 'P0001';
  end if;

  -- 3. Verify contractor profile is approved
  if not exists (
    select 1 from public.contractor_profiles
    where id = v_bid.contractor_id and status = 'approved'
  ) then
    raise exception 'contractor_not_approved: contractor % is not approved', v_bid.contractor_id using errcode = 'P0001';
  end if;

  -- 4. Mark winning bid as awarded
  update public.contractor_bids
  set status = 'awarded', updated_at = pg_catalog.now()
  where id = p_bid_id;

  -- 5. Mark all competing submitted bids for this grievance as rejected
  update public.contractor_bids
  set status = 'rejected', updated_at = pg_catalog.now()
  where grievance_id = v_bid.grievance_id
    and id <> p_bid_id
    and status = 'submitted';

  -- 6. Transition grievance: triaged -> assigned + assign contractor
  update public.grievances
  set status = 'assigned',
      assigned_contractor_id = v_bid.contractor_id,
      updated_at = pg_catalog.now()
  where id = v_bid.grievance_id;

  -- 7. Record status history
  insert into public.status_history (
    grievance_id,
    status,
    updated_by,
    notes,
    "timestamp"
  ) values (
    v_bid.grievance_id,
    'assigned',
    auth.uid(),
    'Bid awarded to contractor',
    pg_catalog.now()
  );

  return pg_catalog.jsonb_build_object(
    'success', true,
    'grievance_id', v_bid.grievance_id,
    'contractor_id', v_bid.contractor_id,
    'awarded_bid_id', p_bid_id
  );
end;
$$;

-- ==============================================================================
-- 5. Get Assigned Contractor Business Name RPC
-- Privacy protection: Citizens may read ONLY the business_name of their assigned
-- contractor. Exposes no contact, license, or other contractor details to citizen.
-- NULL-safe caller identity: Unauthenticated callers return NULL.
-- Source: architecture.md §3 lines 419-421, design.md D-A
-- ==============================================================================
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

  v_caller_role := coalesce(public.current_user_role()::text, '');

  -- Validate caller has authorized relationship to this grievance
  if not exists (
    select 1 from public.grievances g
    where g.id = p_grievance_id
      and (
        g.citizen_id = v_caller_uid
        or g.assigned_contractor_id = v_caller_uid
        or v_caller_role in ('staff', 'admin')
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

-- ==============================================================================
-- 6. Maintenance: Cleanup Expired Upload Reservations
-- Database row maintenance for abandoned intake upload sessions.
-- Note: Deletes database reservation records; Storage object sweeping is handled
-- separately via a scheduled storage worker using the service role.
-- ==============================================================================
create or replace function public.cleanup_expired_upload_reservations()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted_count int;
begin
  -- Restrict execution strictly to service_role (or admin via SQL console)
  if coalesce(pg_catalog.current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and coalesce(public.current_user_role()::text, '') <> 'admin' then
    raise exception 'unauthorized: service_role or admin required' using errcode = '42501';
  end if;

  delete from public.grievance_upload_reservations
  where consumed_at is null
    and expires_at < (pg_catalog.now() - interval '24 hours');

  get diagnostics v_deleted_count = row_count;
  return v_deleted_count;
end;
$$;

-- ==============================================================================
-- 7. Explicit RPC Permissions & Execution Privilege Hardening
-- ==============================================================================
revoke execute on function public.admin_get_metrics() from public, anon;
grant execute on function public.admin_get_metrics() to authenticated;

revoke execute on function public.award_bid(uuid) from public, anon;
grant execute on function public.award_bid(uuid) to authenticated;

revoke execute on function public.get_assigned_contractor_name(uuid) from public, anon;
grant execute on function public.get_assigned_contractor_name(uuid) to authenticated;

-- Restrict maintenance cleanup strictly to service_role; ordinary authenticated and anon callers are revoked
revoke execute on function public.cleanup_expired_upload_reservations() from public, anon, authenticated;
grant execute on function public.cleanup_expired_upload_reservations() to service_role;
