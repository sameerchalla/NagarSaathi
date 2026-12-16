-- ==============================================================================
-- NagarSaathi Migration 13: Staff & Admin Provisioning, Zone Access & Audit
-- Authoritative Source: PRD.md R1-R5, architecture.md §2, §3, §4
-- Reconciles:
--   1. Introduces public.account_status enum ('active', 'pending_first_login', 'suspended').
--   2. Adds lifecycle and suspension columns to public.users:
--      (status, must_change_password, suspended_at, suspended_by, first_login_at).
--   3. Hardens public.handle_new_user() to permit service-role and administrative
--      provisioning of 'staff' and 'admin' roles with 'pending_first_login' state,
--      while strictly locking public registration to 'citizen' and 'contractor'.
--   4. Creates public.staff_zone_assignments with composite PK and cascade FKs.
--   5. Updates public.grievances RLS to restrict officers strictly to assigned zones
--      and fail closed for suspended users across all personas.
--   6. Hardens award_bid() RPC to verify staff officer zone jurisdiction before awarding.
--   7. Creates append-only public.account_management_audit with anti-tampering trigger.
--   8. Implements prevent_last_admin_lockout trigger on public.users.
-- ==============================================================================

-- 1. Account Status Enum
do $$
begin
  if not exists (select 1 from pg_type where typname = 'account_status') then
    create type public.account_status as enum (
      'active',
      'pending_first_login',
      'suspended'
    );
  end if;
end $$;

-- 2. Alter public.users Table
do $$
begin
  if not exists (
    select 1 from information_schema.columns 
    where table_schema = 'public' and table_name = 'users' and column_name = 'status'
  ) then
    alter table public.users add column status public.account_status not null default 'active';
  end if;

  if not exists (
    select 1 from information_schema.columns 
    where table_schema = 'public' and table_name = 'users' and column_name = 'must_change_password'
  ) then
    alter table public.users add column must_change_password boolean not null default false;
  end if;

  if not exists (
    select 1 from information_schema.columns 
    where table_schema = 'public' and table_name = 'users' and column_name = 'suspended_at'
  ) then
    alter table public.users add column suspended_at timestamptz;
  end if;

  if not exists (
    select 1 from information_schema.columns 
    where table_schema = 'public' and table_name = 'users' and column_name = 'suspended_by'
  ) then
    alter table public.users add column suspended_by uuid references public.users(id) on delete set null;
  end if;

  if not exists (
    select 1 from information_schema.columns 
    where table_schema = 'public' and table_name = 'users' and column_name = 'first_login_at'
  ) then
    alter table public.users add column first_login_at timestamptz;
  end if;
end $$;

create index if not exists idx_users_status on public.users(status);
create index if not exists idx_users_role_status on public.users(role, status);

-- 3. Account Status Helper Functions
create or replace function public.is_current_user_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when coalesce(pg_catalog.current_setting('request.jwt.claim.role', true), '') = 'service_role' then true
    else coalesce(
      (select status = 'active' from public.users where id = auth.uid()),
      false
    )
  end;
$$;

create or replace function public.current_user_status()
returns public.account_status
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select status from public.users where id = auth.uid()),
    null::public.account_status
  );
$$;

revoke execute on function public.is_current_user_active() from public;
grant execute on function public.is_current_user_active() to authenticated, anon;

revoke execute on function public.current_user_status() from public;
grant execute on function public.current_user_status() to authenticated, anon;

-- 4. Reconcile public.handle_new_user()
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_raw_app_meta jsonb;
  v_app_role text;
  v_user_role text;
  v_assigned_role public.user_role;
  v_is_service_role boolean;
  v_status public.account_status;
  v_must_change_password boolean;
begin
  -- Safely extract raw_app_meta_data regardless of whether column exists on auth.users in test mocks
  v_raw_app_meta := coalesce(pg_catalog.to_jsonb(new)->'raw_app_meta_data', '{}'::jsonb);
  v_app_role := coalesce(v_raw_app_meta->>'role', '');
  v_user_role := coalesce(new.raw_user_meta_data->>'role', '');
  v_is_service_role := coalesce(pg_catalog.current_setting('request.jwt.claim.role', true), '') = 'service_role';

  -- Determine assigned role:
  -- Only administrative provisioning (service_role OR explicit app_metadata set via Admin API)
  -- is authorized to create 'staff' or 'admin' accounts.
  if (v_is_service_role or v_app_role in ('staff', 'admin')) and coalesce(nullif(v_app_role, ''), v_user_role) in ('staff', 'admin') then
    v_assigned_role := coalesce(nullif(v_app_role, ''), v_user_role)::public.user_role;
    v_status := coalesce((v_raw_app_meta->>'status')::public.account_status, 'pending_first_login'::public.account_status);
    v_must_change_password := coalesce((v_raw_app_meta->>'must_change_password')::boolean, true);
  else
    -- Public registration: strictly constrained to citizen or contractor
    if v_user_role = 'contractor' then
      v_assigned_role := 'contractor'::public.user_role;
    else
      v_assigned_role := 'citizen'::public.user_role;
    end if;
    v_status := 'active'::public.account_status;
    v_must_change_password := false;
  end if;

  -- Establish transaction-local auth sync capability to satisfy trg_users_field_immutability
  perform pg_catalog.set_config('nagarsaathi.auth_sync', 'true', true);

  insert into public.users (
    id,
    name,
    email,
    role,
    status,
    must_change_password,
    confirmed_at
  )
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', 'User'),
    new.email,
    v_assigned_role,
    v_status,
    v_must_change_password,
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

revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- 5. Hardened User Field Immutability Trigger Function
create or replace function public.enforce_user_field_immutability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_in_auth_sync boolean;
  v_caller_role text;
begin
  -- Bypass for service_role (server-side administrative provisioning, first-login action, migrations)
  if coalesce(pg_catalog.current_setting('request.jwt.claim.role', true), '') = 'service_role' then
    return new;
  end if;

  v_caller_role := coalesce(public.current_user_role()::text, '');

  -- Check transaction-local capability established exclusively by trusted auth triggers
  v_in_auth_sync := coalesce(pg_catalog.current_setting('nagarsaathi.auth_sync', true), '') = 'true';

  -- Disallow mutating user id
  if new.id <> old.id then
    raise exception 'unauthorized_field_mutation: user id is immutable' using errcode = '42501';
  end if;

  -- Disallow mutating created_at timestamp
  if new.created_at <> old.created_at then
    raise exception 'unauthorized_field_mutation: created_at is immutable' using errcode = '42501';
  end if;

  -- Disallow mutating email directly (must go through Supabase Auth email workflow)
  if new.email <> old.email then
    if not v_in_auth_sync then
      raise exception 'unauthorized_field_mutation: email must be updated via auth flow' using errcode = '42501';
    end if;
  end if;

  -- Disallow mutating confirmed_at directly (managed exclusively by auth trigger)
  if new.confirmed_at is distinct from old.confirmed_at then
    if not v_in_auth_sync then
      raise exception 'unauthorized_field_mutation: confirmed_at is managed by auth system' using errcode = '42501';
    end if;
  end if;

  -- Disallow role escalation; only admin can modify user roles
  if new.role <> old.role then
    if v_caller_role <> 'admin' then
      raise exception 'privilege_escalation_attempt: cannot modify user role' using errcode = '42501';
    end if;
  end if;

  -- Disallow mutating account lifecycle status fields by non-admin users
  if (new.status is distinct from old.status or
      new.must_change_password is distinct from old.must_change_password or
      new.suspended_at is distinct from old.suspended_at or
      new.suspended_by is distinct from old.suspended_by or
      new.first_login_at is distinct from old.first_login_at) then
    if v_caller_role <> 'admin' then
      raise exception 'unauthorized_field_mutation: account lifecycle status can only be modified by admin or service_role' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.enforce_user_field_immutability() from public, anon, authenticated;

-- 6. Last Active Administrator Protection Trigger
create or replace function public.prevent_last_admin_lockout()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_remaining_admins int;
begin
  -- Advisory lock serializes concurrent admin modifications
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('nagarsaathi.admin_lockout_guard'));

  if tg_op = 'DELETE' then
    if old.role = 'admin' and old.status = 'active' then
      select count(*) into v_remaining_admins
      from public.users
      where role = 'admin' and status = 'active' and id <> old.id;

      if v_remaining_admins = 0 then
        raise exception 'last_active_admin_lockout: cannot delete the sole remaining active administrator' using errcode = 'P0001';
      end if;
    end if;
    return old;
  elsif tg_op = 'UPDATE' then
    if old.role = 'admin' and old.status = 'active' then
      if new.role <> 'admin' or new.status <> 'active' then
        select count(*) into v_remaining_admins
        from public.users
        where role = 'admin' and status = 'active' and id <> old.id;

        if v_remaining_admins = 0 then
          raise exception 'last_active_admin_lockout: cannot suspend, demote, or deactivate the sole remaining active administrator' using errcode = 'P0001';
        end if;
      end if;
    end if;
    return new;
  end if;

  return null;
end;
$$;

drop trigger if exists trg_prevent_last_admin_lockout on public.users;
create trigger trg_prevent_last_admin_lockout
  before update or delete on public.users
  for each row execute function public.prevent_last_admin_lockout();

revoke execute on function public.prevent_last_admin_lockout() from public, anon, authenticated;

-- 7. Officer Jurisdiction Relational Table
create table if not exists public.staff_zone_assignments (
  user_id     uuid not null references public.users(id) on delete cascade,
  zone        text not null references public.zones(name) on delete cascade,
  assigned_by uuid references public.users(id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (user_id, zone)
);

create index if not exists idx_staff_zone_user_id on public.staff_zone_assignments(user_id);
create index if not exists idx_staff_zone_zone on public.staff_zone_assignments(zone);

alter table public.staff_zone_assignments enable row level security;
alter table public.staff_zone_assignments force row level security;

drop policy if exists staff_zone_select on public.staff_zone_assignments;
create policy staff_zone_select on public.staff_zone_assignments
  for select using (
    (user_id = auth.uid() and public.is_current_user_active())
    or (public.current_user_role() = 'admin' and public.is_current_user_active())
  );

drop policy if exists staff_zone_admin_insert on public.staff_zone_assignments;
create policy staff_zone_admin_insert on public.staff_zone_assignments
  for insert with check (
    public.current_user_role() = 'admin'
    and public.is_current_user_active()
  );

drop policy if exists staff_zone_admin_update on public.staff_zone_assignments;
create policy staff_zone_admin_update on public.staff_zone_assignments
  for update using (
    public.current_user_role() = 'admin'
    and public.is_current_user_active()
  )
  with check (
    public.current_user_role() = 'admin'
    and public.is_current_user_active()
  );

drop policy if exists staff_zone_admin_delete on public.staff_zone_assignments;
create policy staff_zone_admin_delete on public.staff_zone_assignments
  for delete using (
    public.current_user_role() = 'admin'
    and public.is_current_user_active()
  );

-- 8. Append-Only Account Management Audit Table
create table if not exists public.account_management_audit (
  id             uuid primary key default gen_random_uuid(),
  actor_id       uuid references public.users(id) on delete set null,
  target_user_id uuid references public.users(id) on delete set null,
  action         text not null check (action in (
    'officer_provisioned',
    'admin_provisioned',
    'account_suspended',
    'account_reactivated',
    'temporary_password_generated',
    'temporary_password_reset',
    'first_login_completed',
    'zone_assigned',
    'zone_removed',
    'profile_updated'
  )),
  metadata       jsonb not null default '{}'::jsonb,
  created_at     timestamptz not null default now()
);

create index if not exists idx_account_audit_target on public.account_management_audit(target_user_id);
create index if not exists idx_account_audit_actor on public.account_management_audit(actor_id);
create index if not exists idx_account_audit_action on public.account_management_audit(action);
create index if not exists idx_account_audit_created_at on public.account_management_audit(created_at desc);

create or replace function public.prevent_account_audit_tampering()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'audit_log_immutable: updates and deletions are strictly prohibited on account_management_audit' using errcode = '42501';
end;
$$;

drop trigger if exists trg_prevent_account_audit_tampering on public.account_management_audit;
create trigger trg_prevent_account_audit_tampering
  before update or delete on public.account_management_audit
  for each row execute function public.prevent_account_audit_tampering();

revoke execute on function public.prevent_account_audit_tampering() from public, anon, authenticated;

alter table public.account_management_audit enable row level security;
alter table public.account_management_audit force row level security;

drop policy if exists account_audit_admin_select on public.account_management_audit;
create policy account_audit_admin_select on public.account_management_audit
  for select using (
    public.current_user_role() = 'admin'
    and public.is_current_user_active()
  );

drop policy if exists account_audit_insert_authorized on public.account_management_audit;
create policy account_audit_insert_authorized on public.account_management_audit
  for insert with check (
    (public.current_user_role() = 'admin' and public.is_current_user_active())
    or (action = 'first_login_completed' and target_user_id = auth.uid())
  );

-- 9. Reconcile public.users RLS Policies
drop policy if exists users_update_self on public.users;
create policy users_update_self on public.users
  for update
  using (id = auth.uid() and public.is_current_user_active())
  with check (id = auth.uid() and public.is_current_user_active());

drop policy if exists users_select_admin on public.users;
create policy users_select_admin on public.users
  for select using (public.current_user_role() = 'admin' and public.is_current_user_active());

-- 10. Reconcile public.grievances RLS Policies for Zone Isolation & Suspension Fail-Closed
drop policy if exists grievances_citizen_select on public.grievances;
create policy grievances_citizen_select on public.grievances
  for select using (
    citizen_id = auth.uid()
    and public.is_current_user_active()
  );

drop policy if exists grievances_citizen_insert on public.grievances;
create policy grievances_citizen_insert on public.grievances
  for insert with check (
    citizen_id = auth.uid()
    and public.current_user_role() = 'citizen'
    and public.is_current_user_active()
    and status = 'filed'
    and priority is null
    and assigned_contractor_id is null
  );

drop policy if exists grievances_staff_select on public.grievances;
create policy grievances_staff_select on public.grievances
  for select using (
    public.current_user_role() = 'staff'
    and public.is_current_user_active()
    and exists (
      select 1 from public.staff_zone_assignments sza
      where sza.user_id = auth.uid()
        and sza.zone = grievances.zone
    )
  );

drop policy if exists grievances_staff_update on public.grievances;
create policy grievances_staff_update on public.grievances
  for update using (
    public.current_user_role() = 'staff'
    and public.is_current_user_active()
    and exists (
      select 1 from public.staff_zone_assignments sza
      where sza.user_id = auth.uid()
        and sza.zone = grievances.zone
    )
  )
  with check (
    public.current_user_role() = 'staff'
    and public.is_current_user_active()
    and status in ('triaged', 'assigned')
    and exists (
      select 1 from public.staff_zone_assignments sza
      where sza.user_id = auth.uid()
        and sza.zone = grievances.zone
    )
  );

drop policy if exists grievances_contractor_select on public.grievances;
create policy grievances_contractor_select on public.grievances
  for select using (
    public.current_user_role() = 'contractor'
    and public.is_current_user_active()
    and (
      assigned_contractor_id = auth.uid()
      or (
        status = 'triaged'
        and exists (
          select 1 from public.contractor_profiles p
          where p.id = auth.uid()
            and p.status = 'approved'
            and p.trade_category_id = grievances.category_id
            and grievances.zone = any (p.preferred_zones)
        )
      )
    )
  );

drop policy if exists grievances_contractor_update on public.grievances;
create policy grievances_contractor_update on public.grievances
  for update using (
    public.current_user_role() = 'contractor'
    and public.is_current_user_active()
    and assigned_contractor_id = auth.uid()
    and status in ('assigned', 'in_progress')
  )
  with check (
    assigned_contractor_id = auth.uid()
    and status in ('in_progress', 'resolved')
  );

drop policy if exists grievances_admin_select on public.grievances;
create policy grievances_admin_select on public.grievances
  for select using (
    public.current_user_role() = 'admin'
    and public.is_current_user_active()
  );

-- 11. Reconcile award_bid RPC for Staff Zone Jurisdiction & Active Status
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
  -- 1. Check caller role and active account status
  v_caller_role := coalesce(public.current_user_role()::text, '');
  if v_caller_role not in ('staff', 'admin') then
    raise exception 'unauthorized: staff or admin role required to award bids' using errcode = '42501';
  end if;

  if not public.is_current_user_active() then
    raise exception 'unauthorized: account is not active' using errcode = '42501';
  end if;

  -- 2. Fetch target bid
  select * into v_bid
  from public.contractor_bids
  where id = p_bid_id;

  if not found then
    raise exception 'bid_not_found: %', p_bid_id using errcode = 'P0002';
  end if;

  if v_bid.status <> 'submitted' then
    raise exception 'invalid_bid_status: bid is already %', v_bid.status using errcode = 'P0001';
  end if;

  -- 3. Pessimistic lock on grievance to prevent race conditions across concurrent callers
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

  -- 4. Zone jurisdiction check for municipal staff
  if v_caller_role = 'staff' then
    if not exists (
      select 1 from public.staff_zone_assignments
      where user_id = auth.uid()
        and zone = v_grievance.zone
    ) then
      raise exception 'unauthorized: staff officer does not have jurisdiction over zone %', v_grievance.zone using errcode = '42501';
    end if;
  end if;

  -- 5. Verify contractor profile is approved
  if not exists (
    select 1 from public.contractor_profiles
    where id = v_bid.contractor_id and status = 'approved'
  ) then
    raise exception 'contractor_not_approved: contractor % is not approved', v_bid.contractor_id using errcode = 'P0001';
  end if;

  -- Set transaction-local flag authorizing contractor assignment in immutability trigger
  perform pg_catalog.set_config('nagarsaathi.in_award_bid', 'true', true);

  -- 6. Mark winning bid as awarded
  update public.contractor_bids
  set status = 'awarded', updated_at = pg_catalog.now()
  where id = p_bid_id;

  -- 7. Mark all competing submitted bids for this grievance as rejected
  update public.contractor_bids
  set status = 'rejected', updated_at = pg_catalog.now()
  where grievance_id = v_bid.grievance_id
    and id <> p_bid_id
    and status = 'submitted';

  -- 8. Transition grievance: triaged -> assigned + assign contractor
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
