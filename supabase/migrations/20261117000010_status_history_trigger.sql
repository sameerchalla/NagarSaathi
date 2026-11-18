-- ==============================================================================
-- NagarSaathi Migration 10: Automatic Status History Trigger & Audit Integrity
-- Authoritative Source: architecture.md §2.2, §2.3, §4 (History append trigger)
-- Reconciles: Implements the canonical "history append" trigger promised in
--             architecture.md line 46, guaranteeing that every grievance status
--             transition automatically creates exactly one status_history record
--             within the same atomic database transaction.
-- ==============================================================================

-- 1. Ensure Unique Constraint on (grievance_id, status)
-- Since the state machine is strictly forward-only (filed -> triaged -> assigned -> in_progress -> resolved),
-- each status occurs exactly once per grievance lifecycle.
create unique index if not exists idx_status_history_grievance_status
  on public.status_history (grievance_id, status);

-- 2. Trigger Function: Log Grievance Status History
create or replace function public.log_grievance_status_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_notes text;
  v_jwt_claim text;
begin
  -- For UPDATE operations, only log when status actually changes
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then
    return new;
  end if;

  -- Read authenticated user ID from JWT context if available
  v_jwt_claim := pg_catalog.current_setting('request.jwt.claim.sub', true);
  if v_jwt_claim is not null and v_jwt_claim <> '' then
    v_user_id := v_jwt_claim::uuid;
  else
    -- Fallback for direct SQL, migrations, or RPC contexts
    v_user_id := case
      when tg_op = 'INSERT' then new.citizen_id
      when new.status in ('in_progress', 'resolved') then coalesce(new.assigned_contractor_id, new.citizen_id)
      when new.status = 'assigned' then coalesce(new.assigned_contractor_id, new.citizen_id)
      else new.citizen_id
    end;
  end if;

  -- Generate descriptive audit transition note
  v_notes := case new.status
    when 'filed' then 'Grievance filed by citizen with photographic proof'
    when 'triaged' then 'Status transitioned from ' || coalesce(old.status::text, 'filed') || ' to triaged by municipal staff'
    when 'assigned' then 'Status transitioned from ' || coalesce(old.status::text, 'triaged') || ' to assigned'
    when 'in_progress' then 'Status transitioned from ' || coalesce(old.status::text, 'assigned') || ' to in_progress by contractor'
    when 'resolved' then 'Status transitioned from ' || coalesce(old.status::text, 'in_progress') || ' to resolved with fix proof'
    else 'Status transitioned to ' || new.status::text
  end;

  -- Append immutable history record in the exact same transaction
  insert into public.status_history (
    grievance_id,
    status,
    updated_by,
    notes,
    "timestamp"
  )
  values (
    new.id,
    new.status,
    v_user_id,
    v_notes,
    pg_catalog.now()
  )
  on conflict (grievance_id, status) do update set
    notes = case
      when excluded.notes is not null 
           and excluded.notes not like 'Status transitioned%' 
           and excluded.notes not like 'Grievance filed%'
      then excluded.notes
      else public.status_history.notes
    end,
    updated_by = coalesce(excluded.updated_by, public.status_history.updated_by);

  return new;
end;
$$;

-- 3. Register Trigger on public.grievances
drop trigger if exists trg_grievance_status_history on public.grievances;

create trigger trg_grievance_status_history
  after insert or update of status on public.grievances
  for each row execute function public.log_grievance_status_history();

-- 4. Restrict Execution Privileges
revoke execute on function public.log_grievance_status_history() from public, anon, authenticated;

-- 5. Reconcile award_bid RPC to use ON CONFLICT when writing status history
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

  -- 7. Record status history (idempotent with trg_grievance_status_history)
  insert into public.status_history (
    grievance_id,
    status,
    updated_by,
    notes,
    "timestamp"
  ) values (
    v_bid.grievance_id,
    'assigned',
    coalesce(nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid, v_bid.contractor_id),
    'Bid awarded to contractor',
    pg_catalog.now()
  )
  on conflict (grievance_id, status) do update set
    notes = excluded.notes,
    updated_by = coalesce(excluded.updated_by, public.status_history.updated_by);

  return pg_catalog.jsonb_build_object(
    'success', true,
    'grievance_id', v_bid.grievance_id,
    'contractor_id', v_bid.contractor_id,
    'awarded_bid_id', p_bid_id
  );
end;
$$;
