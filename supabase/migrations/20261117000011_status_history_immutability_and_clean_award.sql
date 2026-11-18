-- ==============================================================================
-- NagarSaathi Migration 11: Status History Immutability, Clean Award RPC & Field Protection
-- Authoritative Source: architecture.md §2.2, §2.3, §3.2, §4
-- Reconciles:
--   1. Replaces 'ON CONFLICT DO UPDATE' in log_grievance_status_history with 'DO NOTHING',
--      guaranteeing that historical audit records are strictly immutable and never mutated.
--   2. Removes redundant secondary manual insert from award_bid() RPC so the trigger is
--      the single authoritative writer of status history.
--   3. Hardens enforce_grievance_field_immutability():
--      - Blocks staff from mutating citizen intake photos_url.
--      - Restricts contractor assignment exclusively to award_bid() RPC by verifying
--        the transaction-local 'nagarsaathi.in_award_bid' context.
-- ==============================================================================

-- 1. Hardened Grievance Field Immutability Function
create or replace function public.enforce_grievance_field_immutability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
begin
  -- Bypass for service_role (server-side administrative provisioning and migrations)
  if coalesce(pg_catalog.current_setting('request.jwt.claim.role', true), '') = 'service_role' then
    return new;
  end if;

  v_caller_role := coalesce(public.current_user_role()::text, '');

  -- Universal protected fields (immutable across all user roles)
  if new.id <> old.id then
    raise exception 'unauthorized_field_mutation: grievance id is immutable' using errcode = '42501';
  end if;

  if new.created_at <> old.created_at then
    raise exception 'unauthorized_field_mutation: created_at is immutable' using errcode = '42501';
  end if;

  if new.citizen_id <> old.citizen_id then
    raise exception 'unauthorized_field_mutation: citizen_id is immutable' using errcode = '42501';
  end if;

  if new.category_id <> old.category_id then
    raise exception 'unauthorized_field_mutation: category_id is immutable' using errcode = '42501';
  end if;

  if new.zone <> old.zone then
    raise exception 'unauthorized_field_mutation: zone is immutable' using errcode = '42501';
  end if;

  -- Contractor-specific field protections
  if v_caller_role = 'contractor' then
    if new.assigned_contractor_id is distinct from old.assigned_contractor_id then
      raise exception 'unauthorized_field_mutation: contractor cannot reassign work order' using errcode = '42501';
    end if;

    if new.priority is distinct from old.priority then
      raise exception 'unauthorized_field_mutation: contractor cannot modify priority' using errcode = '42501';
    end if;

    if new.description <> old.description then
      raise exception 'unauthorized_field_mutation: contractor cannot modify grievance description' using errcode = '42501';
    end if;

    if new.photos_url is distinct from old.photos_url then
      raise exception 'unauthorized_field_mutation: contractor cannot modify intake photos' using errcode = '42501';
    end if;
  end if;

  -- Staff-specific field protections
  if v_caller_role = 'staff' then
    if new.description <> old.description then
      raise exception 'unauthorized_field_mutation: staff cannot modify citizen description' using errcode = '42501';
    end if;

    if new.photos_url is distinct from old.photos_url then
      raise exception 'unauthorized_field_mutation: staff cannot modify citizen intake photos' using errcode = '42501';
    end if;

    -- Staff can only assign contractor via award_bid() RPC
    if new.assigned_contractor_id is distinct from old.assigned_contractor_id then
      if coalesce(pg_catalog.current_setting('nagarsaathi.in_award_bid', true), '') <> 'true' then
        raise exception 'unauthorized_field_mutation: contractor assignment must occur via award_bid() RPC' using errcode = '42501';
      end if;
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.enforce_grievance_field_immutability() from public, anon, authenticated;

-- 2. Hardened Status History Trigger Function (Immutable Single Authoritative Writer)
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

  -- Read authenticated user ID from session context
  v_jwt_claim := pg_catalog.current_setting('request.jwt.claim.sub', true);
  if v_jwt_claim is not null and v_jwt_claim <> '' then
    v_user_id := v_jwt_claim::uuid;
  else
    v_user_id := coalesce(
      auth.uid(),
      case
        when tg_op = 'INSERT' then new.citizen_id
        when new.status = 'assigned' then coalesce(new.assigned_contractor_id, new.citizen_id)
        when new.status in ('in_progress', 'resolved') then coalesce(new.assigned_contractor_id, new.citizen_id)
        else new.citizen_id
      end
    );
  end if;

  -- Generate descriptive audit transition note
  v_notes := case new.status
    when 'filed' then 'Grievance filed by citizen with photographic proof'
    when 'triaged' then 'Status transitioned from ' || coalesce(old.status::text, 'filed') || ' to triaged by municipal staff'
    when 'assigned' then 'Status transitioned from ' || coalesce(old.status::text, 'triaged') || ' to assigned via contractor award'
    when 'in_progress' then 'Status transitioned from ' || coalesce(old.status::text, 'assigned') || ' to in_progress by contractor'
    when 'resolved' then 'Status transitioned from ' || coalesce(old.status::text, 'in_progress') || ' to resolved with fix proof'
    else 'Status transitioned to ' || new.status::text
  end;

  -- Append history record; on conflict DO NOTHING so original historical record remains immutable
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
  on conflict (grievance_id, status) do nothing;

  return new;
end;
$$;

revoke execute on function public.log_grievance_status_history() from public, anon, authenticated;

-- 3. Clean Atomic award_bid RPC
-- Sets transaction-local context 'nagarsaathi.in_award_bid' and relies solely on
-- trg_grievance_status_history for atomic audit logging.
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

  -- 2. Pessimistic lock on grievance to prevent race conditions across concurrent callers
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

  -- Set transaction-local flag authorizing contractor assignment in trigger
  perform pg_catalog.set_config('nagarsaathi.in_award_bid', 'true', true);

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
  -- trg_grievance_status_history automatically records exactly 1 history row atomically
  update public.grievances
  set status = 'assigned',
      assigned_contractor_id = v_bid.contractor_id,
      updated_at = pg_catalog.now()
  where id = v_bid.grievance_id;

  return pg_catalog.jsonb_build_object(
    'success', true,
    'grievance_id', v_bid.grievance_id,
    'contractor_id', v_bid.contractor_id,
    'awarded_bid_id', p_bid_id
  );
end;
$$;

revoke execute on function public.award_bid(uuid) from public, anon;
grant execute on function public.award_bid(uuid) to authenticated;
