-- ==============================================================================
-- NagarSaathi Migration 03: Functions, State Machine & Triggers
-- Authoritative Source: architecture.md §2.3
-- Hardened: Explicit search_path = '', NULL-safe checks, advisory lock serialization
-- ==============================================================================

-- 1. Automatic Timestamp Maintenance
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists trg_users_updated_at on public.users;
create trigger trg_users_updated_at
  before update on public.users
  for each row execute function public.set_updated_at();

drop trigger if exists trg_grievances_updated_at on public.grievances;
create trigger trg_grievances_updated_at
  before update on public.grievances
  for each row execute function public.set_updated_at();

drop trigger if exists trg_profiles_updated_at on public.contractor_profiles;
create trigger trg_profiles_updated_at
  before update on public.contractor_profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_bids_updated_at on public.contractor_bids;
create trigger trg_bids_updated_at
  before update on public.contractor_bids
  for each row execute function public.set_updated_at();

-- 2. Auth User Mirroring Trigger
-- Mirror auth.users -> public.users on signup.
-- Security constraint: public signup is strictly limited to citizen and contractor.
-- Staff and admin must be provisioned server-side.
-- Source: architecture.md §2.3, PRD.md §4.1, design.md D-E
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested text := coalesce(new.raw_user_meta_data->>'role', 'citizen');
begin
  if requested not in ('citizen', 'contractor') then
    requested := 'citizen';
  end if;

  insert into public.users (id, name, email, role, confirmed_at)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', 'User'),
    new.email,
    requested::public.user_role,
    new.email_confirmed_at
  )
  on conflict (id) do update set
    name = coalesce(excluded.name, public.users.name),
    email = excluded.email,
    confirmed_at = coalesce(excluded.confirmed_at, public.users.confirmed_at),
    updated_at = pg_catalog.now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3. Email Confirmation Sync Trigger
-- Syncs auth.users.email_confirmed_at into public.users.confirmed_at
-- Source: architecture.md §2.3
create or replace function public.handle_user_confirmed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.users
  set confirmed_at = new.email_confirmed_at,
      updated_at = pg_catalog.now()
  where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_confirmed on auth.users;
create trigger on_auth_user_confirmed
  after update of email_confirmed_at on auth.users
  for each row execute function public.handle_user_confirmed();

-- 4. Forward-Only State Machine Transition Trigger
-- Enforces: filed (1) -> triaged (2) -> assigned (3) -> in_progress (4) -> resolved (5)
-- Database-level defense in depth. Backward or skipped transitions are rejected.
-- Source: architecture.md §2.3, design.md §2
create or replace function public.enforce_grievance_transition()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  order_old int;
  order_new int;
begin
  if old.status is distinct from new.status then
    select idx into order_old
    from pg_catalog.unnest(pg_catalog.enum_range(null::public.grievance_status)) with ordinality t(s, idx)
    where s = old.status;

    select idx into order_new
    from pg_catalog.unnest(pg_catalog.enum_range(null::public.grievance_status)) with ordinality t(s, idx)
    where s = new.status;

    if order_new < order_old or order_new > order_old + 1 then
      raise exception 'invalid_status_transition: % -> %', old.status, new.status;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_grievance_transition on public.grievances;
create trigger trg_grievance_transition
  before update of status on public.grievances
  for each row execute function public.enforce_grievance_transition();

-- 5. Role Helper Function for RLS Policies
-- Marked STABLE and SECURITY DEFINER with fixed search_path to avoid recursive RLS.
-- Gracefully handles unauthenticated callers (auth.uid() is null -> returns NULL).
-- Source: architecture.md §2.3
create or replace function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select role from public.users where id = auth.uid()),
    null::public.user_role
  );
$$;

-- 6. Evidence Limits Enforcement Trigger
-- Enforces PRD bounds: intake <= 5, fix_before <= 3, fix_after <= 3
create or replace function public.enforce_evidence_limits()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count int;
  v_max int;
begin
  v_max := case new.evidence_type
    when 'intake' then 5
    when 'fix_before' then 3
    when 'fix_after' then 3
  end;

  select count(*) into v_count
  from public.grievance_evidence
  where grievance_id = new.grievance_id
    and evidence_type = new.evidence_type
    and id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);

  if v_count >= v_max then
    raise exception 'evidence_limit_exceeded: maximum % % photos permitted per grievance', v_max, new.evidence_type;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_evidence_limits on public.grievance_evidence;
create trigger trg_evidence_limits
  before insert or update on public.grievance_evidence
  for each row execute function public.enforce_evidence_limits();

-- 7. User Field Immutability Trigger
-- Enforces: id, role, email, confirmed_at, created_at cannot be mutated by regular users.
-- Client updates are strictly restricted to non-privileged fields (e.g., name).
-- Prevents RLS recursion and guarantees engine-level immutability across all update queries.
create or replace function public.enforce_user_field_immutability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Bypass for service_role (server-side provisioning and migrations)
  if coalesce(pg_catalog.current_setting('request.jwt.claim.role', true), '') = 'service_role' then
    return new;
  end if;

  -- Disallow mutating user id
  if new.id <> old.id then
    raise exception 'unauthorized_field_mutation: user id is immutable' using errcode = '42501';
  end if;

  -- Disallow mutating created_at
  if new.created_at <> old.created_at then
    raise exception 'unauthorized_field_mutation: created_at is immutable' using errcode = '42501';
  end if;

  -- Disallow mutating email directly (must go through Supabase Auth email workflow)
  if new.email <> old.email then
    raise exception 'unauthorized_field_mutation: email must be updated via auth flow' using errcode = '42501';
  end if;

  -- Disallow mutating confirmed_at directly (managed exclusively by auth trigger)
  if new.confirmed_at is distinct from old.confirmed_at then
    raise exception 'unauthorized_field_mutation: confirmed_at is managed by auth system' using errcode = '42501';
  end if;

  -- Disallow role escalation; only admin can modify user roles (NULL-safe check)
  if new.role <> old.role then
    if coalesce(public.current_user_role()::text, '') <> 'admin' then
      raise exception 'privilege_escalation_attempt: cannot modify user role' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_users_field_immutability on public.users;
create trigger trg_users_field_immutability
  before update on public.users
  for each row execute function public.enforce_user_field_immutability();

-- 8. Upload Reservation Rate Limiting & Concurrency Trigger
-- Restricts each citizen to at most 5 active, unconsumed reservations.
-- Concurrency safe: Serializes concurrent reservation attempts per citizen via advisory lock.
create or replace function public.check_reservation_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_active int;
begin
  if new.citizen_id is null then
    raise exception 'invalid_citizen_id: citizen_id is required' using errcode = '42501';
  end if;

  -- Transaction-level advisory lock serialized per citizen
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(new.citizen_id::text));

  select count(*) into v_active
  from public.grievance_upload_reservations
  where citizen_id = new.citizen_id
    and consumed_at is null
    and expires_at > pg_catalog.now();

  if v_active >= 5 then
    raise exception 'reservation_limit_exceeded: maximum 5 active unsubmitted upload reservations allowed' using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_reservation_rate_limit on public.grievance_upload_reservations;
create trigger trg_reservation_rate_limit
  before insert on public.grievance_upload_reservations
  for each row execute function public.check_reservation_rate_limit();

-- 9. Automatic Upload Reservation Consumption Trigger
-- Marks reservation as consumed upon grievance creation.
create or replace function public.consume_upload_reservation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.grievance_upload_reservations
  set consumed_at = pg_catalog.now()
  where id = new.id
    and consumed_at is null;

  return new;
end;
$$;

drop trigger if exists trg_consume_upload_reservation on public.grievances;
create trigger trg_consume_upload_reservation
  after insert on public.grievances
  for each row execute function public.consume_upload_reservation();

-- 10. Evidence Synchronization Triggers
-- Synchronizes grievances.photos_url array with public.grievance_evidence rows
-- maintaining grievance_evidence as the authoritative relational store while preserving
-- grievances.photos_url for rapid array inspection and prototype backwards compatibility.

-- Case A: When grievance is inserted with photos_url, populate grievance_evidence intake rows
create or replace function public.sync_grievance_photos_to_evidence()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_path text;
begin
  if pg_catalog.pg_trigger_depth() > 1 then
    return new;
  end if;

  if new.photos_url is not null and pg_catalog.array_length(new.photos_url, 1) > 0 then
    -- Insert new intake photo rows
    foreach v_path in array new.photos_url loop
      if not exists (
        select 1 from public.grievance_evidence
        where grievance_id = new.id and file_path = v_path
      ) then
        insert into public.grievance_evidence (
          grievance_id,
          uploader_id,
          storage_bucket,
          file_path,
          evidence_type
        ) values (
          new.id,
          new.citizen_id,
          'grievance-photos',
          v_path,
          'intake'
        );
      end if;
    end loop;

    -- Delete intake evidence rows removed from photos_url
    delete from public.grievance_evidence
    where grievance_id = new.id
      and evidence_type = 'intake'
      and not (file_path = any(new.photos_url));
  else
    -- If photos_url is empty, delete all intake evidence for this grievance
    delete from public.grievance_evidence
    where grievance_id = new.id
      and evidence_type = 'intake';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_sync_photos_to_evidence on public.grievances;
create trigger trg_sync_photos_to_evidence
  after insert or update of photos_url on public.grievances
  for each row execute function public.sync_grievance_photos_to_evidence();

-- Case B: When evidence rows are modified, update grievances.photos_url
create or replace function public.sync_evidence_to_grievance_photos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gid uuid;
  v_intake_urls text[];
begin
  if pg_catalog.pg_trigger_depth() > 1 then
    return coalesce(new, old);
  end if;

  v_gid := coalesce(new.grievance_id, old.grievance_id);

  select coalesce(pg_catalog.array_agg(file_path order by created_at asc), '{}')
  into v_intake_urls
  from public.grievance_evidence
  where grievance_id = v_gid and evidence_type = 'intake';

  update public.grievances
  set photos_url = v_intake_urls
  where id = v_gid and photos_url is distinct from v_intake_urls;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_sync_evidence_to_photos on public.grievance_evidence;
create trigger trg_sync_evidence_to_photos
  after insert or update or delete on public.grievance_evidence
  for each row execute function public.sync_evidence_to_grievance_photos();

-- ==============================================================================
-- 11. Explicit Permissions & Execution Privilege Hardening
-- Revoke all execute permissions from PUBLIC on internal trigger functions.
-- ==============================================================================
revoke execute on function public.set_updated_at() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_user_confirmed() from public, anon, authenticated;
revoke execute on function public.enforce_grievance_transition() from public, anon, authenticated;
revoke execute on function public.enforce_evidence_limits() from public, anon, authenticated;
revoke execute on function public.enforce_user_field_immutability() from public, anon, authenticated;
revoke execute on function public.check_reservation_rate_limit() from public, anon, authenticated;
revoke execute on function public.consume_upload_reservation() from public, anon, authenticated;
revoke execute on function public.sync_grievance_photos_to_evidence() from public, anon, authenticated;
revoke execute on function public.sync_evidence_to_grievance_photos() from public, anon, authenticated;

-- Helper function current_user_role is granted to authenticated and anon for RLS evaluation
revoke execute on function public.current_user_role() from public;
grant execute on function public.current_user_role() to authenticated, anon;
