-- ==============================================================================
-- NagarSaathi Migration 09: Fix Contractor Update RLS Recursion & Add Field Immutability
-- Authoritative Source: architecture.md §3.2
-- Reconciles: Eliminates self-referential subqueries in RLS WITH CHECK clause that
-- caused infinite recursion in PostgreSQL 17.
-- Hardens: Adds trg_grievance_field_immutability trigger to enforce strict immutability
-- of citizen_id, category_id, zone, priority, and contractor assignment.
-- ==============================================================================

-- 1. Reconcile RLS Policy for Contractor Grievance Updates
-- Canonical architecture.md §3.2 definition: restricts update to assigned contractor
-- and constrains target status to in_progress or resolved without recursive subqueries.
drop policy if exists grievances_contractor_update on public.grievances;

create policy grievances_contractor_update on public.grievances
  for update using (
    public.current_user_role() = 'contractor'
    and assigned_contractor_id = auth.uid()
    and status in ('assigned', 'in_progress')
  )
  with check (
    assigned_contractor_id = auth.uid()
    and status in ('in_progress', 'resolved')
  );

-- 2. Dedicated Grievance Field Immutability Trigger
-- Enforces that core grievance metadata (citizen ownership, trade category, zone,
-- created timestamp, and contractor assignment) cannot be tampered with during updates.
create or replace function public.enforce_grievance_field_immutability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Bypass for service_role (server-side administrative provisioning and migrations)
  if coalesce(pg_catalog.current_setting('request.jwt.claim.role', true), '') = 'service_role' then
    return new;
  end if;

  -- Disallow mutating grievance primary key id
  if new.id <> old.id then
    raise exception 'unauthorized_field_mutation: grievance id is immutable' using errcode = '42501';
  end if;

  -- Disallow mutating created_at timestamp
  if new.created_at <> old.created_at then
    raise exception 'unauthorized_field_mutation: created_at is immutable' using errcode = '42501';
  end if;

  -- Disallow mutating citizen ownership
  if new.citizen_id <> old.citizen_id then
    raise exception 'unauthorized_field_mutation: citizen_id is immutable' using errcode = '42501';
  end if;

  -- Disallow mutating defect trade category
  if new.category_id <> old.category_id then
    raise exception 'unauthorized_field_mutation: category_id is immutable' using errcode = '42501';
  end if;

  -- Disallow mutating municipal administrative zone
  if new.zone <> old.zone then
    raise exception 'unauthorized_field_mutation: zone is immutable' using errcode = '42501';
  end if;

  -- Contractor-specific field protection
  if coalesce(public.current_user_role()::text, '') = 'contractor' then
    -- Contractor cannot reassign work order to another contractor
    if new.assigned_contractor_id is distinct from old.assigned_contractor_id then
      raise exception 'unauthorized_field_mutation: contractor cannot reassign work order' using errcode = '42501';
    end if;

    -- Contractor cannot mutate triage priority level
    if new.priority is distinct from old.priority then
      raise exception 'unauthorized_field_mutation: contractor cannot modify priority' using errcode = '42501';
    end if;

    -- Contractor cannot alter citizen description text
    if new.description <> old.description then
      raise exception 'unauthorized_field_mutation: contractor cannot modify grievance description' using errcode = '42501';
    end if;

    -- Contractor cannot alter intake photos_url directly (fix evidence must go to grievance_evidence)
    if new.photos_url is distinct from old.photos_url then
      raise exception 'unauthorized_field_mutation: contractor cannot modify intake photos' using errcode = '42501';
    end if;
  end if;

  -- Staff-specific field protection
  if coalesce(public.current_user_role()::text, '') = 'staff' then
    -- Staff cannot modify citizen description text
    if new.description <> old.description then
      raise exception 'unauthorized_field_mutation: staff cannot modify citizen description' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

-- Drop and recreate the immutability trigger
drop trigger if exists trg_grievance_field_immutability on public.grievances;

create trigger trg_grievance_field_immutability
  before update on public.grievances
  for each row execute function public.enforce_grievance_field_immutability();

-- Restrict function execution strictly to database triggers (revoke from public, anon, authenticated)
revoke execute on function public.enforce_grievance_field_immutability() from public, anon, authenticated;
