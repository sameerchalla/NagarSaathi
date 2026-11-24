-- ==============================================================================
-- NagarSaathi Migration 12: Fix Auth Provisioning and User Field Immutability Sync
-- Authoritative Source: architecture.md §2.3, §4
-- Reconciles:
--   Resolves PostgreSQL error 42501 (unauthorized_field_mutation: confirmed_at is
--   managed by auth system) by providing a transaction-local capability
--   ('nagarsaathi.auth_sync') to trusted auth triggers (handle_new_user and
--   handle_user_confirmed). This allows Supabase GoTrue to autoconfirm users
--   upon signup (when mailer_autoconfirm is active) and synchronize email confirmations
--   without triggering premature immutability exceptions.
-- Security Guarantees:
--   1. Transaction-Local & Fail-Closed: 'nagarsaathi.auth_sync' is set with is_local = true,
--      scoped strictly to the executing database transaction, and defaults to false.
--   2. Client Tamper-Proof: Ordinary users, anon, and authenticated roles cannot set
--      session parameters through PostgREST Data API or request metadata.
--   3. Strict Immutability Preserved: User id, created_at, role, and email remain
--      strictly protected against mutation by non-administrative users.
--   4. Zero Role Escalation: Role modifications continue to require admin authorization;
--      public signups remain restricted exclusively to 'citizen' and 'contractor'.
-- ==============================================================================

-- 1. Hardened User Field Immutability Function
create or replace function public.enforce_user_field_immutability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_in_auth_sync boolean;
begin
  -- Bypass for service_role (server-side administrative provisioning and migrations)
  if coalesce(pg_catalog.current_setting('request.jwt.claim.role', true), '') = 'service_role' then
    return new;
  end if;

  -- Check transaction-local capability established exclusively by trusted auth triggers
  v_in_auth_sync := coalesce(pg_catalog.current_setting('nagarsaathi.auth_sync', true), '') = 'true';

  -- Disallow mutating user id (immutable across all roles and contexts)
  if new.id <> old.id then
    raise exception 'unauthorized_field_mutation: user id is immutable' using errcode = '42501';
  end if;

  -- Disallow mutating created_at timestamp (immutable across all roles and contexts)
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

  -- Disallow role escalation; only admin can modify user roles (NULL-safe check)
  if new.role <> old.role then
    if coalesce(public.current_user_role()::text, '') <> 'admin' then
      raise exception 'privilege_escalation_attempt: cannot modify user role' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

-- 2. Hardened Auth User Mirroring Trigger Function
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested text := coalesce(new.raw_user_meta_data->>'role', 'citizen');
begin
  -- Enforce canonical role scoping: public signup allows only 'citizen' or 'contractor'
  if requested not in ('citizen', 'contractor') then
    requested := 'citizen';
  end if;

  -- Establish transaction-local auth sync capability
  perform pg_catalog.set_config('nagarsaathi.auth_sync', 'true', true);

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

-- 3. Hardened Email Confirmation Sync Function
create or replace function public.handle_user_confirmed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Establish transaction-local auth sync capability
  perform pg_catalog.set_config('nagarsaathi.auth_sync', 'true', true);

  update public.users
  set confirmed_at = new.email_confirmed_at,
      updated_at = pg_catalog.now()
  where id = new.id;

  return new;
end;
$$;

-- 4. Restrict execution privileges (defense-in-depth)
revoke execute on function public.enforce_user_field_immutability() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_user_confirmed() from public, anon, authenticated;
