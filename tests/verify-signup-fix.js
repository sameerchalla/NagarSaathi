const { PGlite } = require('@electric-sql/pglite');
const fs = require('fs');
const path = require('path');

async function runVerification() {
  console.log('========================================================================');
  console.log('NAGARSAATHI: CRITICAL AUTH PROVISIONING & IMMUTABILITY VERIFICATION');
  console.log('Testing 10 Mandatory Security Scenarios');
  console.log('========================================================================\n');

  const pg = new PGlite();

  // Setup Supabase and PostgreSQL environment mocks
  await pg.exec(`
    create schema if not exists auth;
    create schema if not exists storage;
    create table if not exists storage.buckets (
      id text primary key,
      name text,
      public boolean default false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    create table if not exists storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text references storage.buckets(id),
      name text,
      owner uuid,
      created_at timestamptz default now(),
      updated_at timestamptz default now()
    );
    create or replace function storage.foldername(name text)
    returns text[] language sql immutable as $$ select string_to_array(name, '/'); $$;

    create table if not exists auth.users (
      id uuid primary key,
      email text unique,
      raw_user_meta_data jsonb default '{}'::jsonb,
      email_confirmed_at timestamptz,
      created_at timestamptz default now()
    );

    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
    end $$;

    create or replace function auth.jwt() returns jsonb language sql stable as $$
      select nullif(current_setting('request.jwt.claims', true), '')::jsonb;
    $$;
    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    create or replace function auth.role() returns text language sql stable as $$
      select nullif(current_setting('request.jwt.claim.role', true), '')::text;
    $$;
  `);

  // Apply historical migrations 01-11
  const migrations = [
    '20261117000001_extensions_and_enums.sql',
    '20261117000002_core_tables.sql',
    '20261117000003_functions_and_triggers.sql',
    '20261117000004_indexes.sql',
    '20261117000005_row_level_security.sql',
    '20261117000006_rpc_and_metrics.sql',
    '20261117000007_storage_buckets.sql',
    '20261117000008_realtime.sql',
    '20261117000009_fix_contractor_update_rls_and_immutability.sql',
    '20261117000010_status_history_trigger.sql',
    '20261117000011_status_history_immutability_and_clean_award.sql'
  ];

  for (const m of migrations) {
    let sql = fs.readFileSync(path.join(__dirname, '../supabase/migrations', m), 'utf8');
    if (m.includes('extensions')) {
      sql = sql.replace(/create extension if not exists "pgcrypto"[^;]*;/gi, '-- pgcrypto skipped');
    }
    await pg.exec(sql);
  }

  // Apply Candidate Migration 12: Fix Auth Provisioning and User Immutability Sync
  const candidateMigration12 = `
-- ==============================================================================
-- NagarSaathi Migration 12: Fix Auth Provisioning and User Field Immutability Sync
-- Authoritative Source: architecture.md §2.3, §4
-- Reconciles:
--   Enables trusted auth sync functions (handle_new_user and handle_user_confirmed)
--   to provision and synchronize public.users.confirmed_at without triggering
--   unauthorized_field_mutation 42501 exceptions when GoTrue autoconfirms users
--   or processes email confirmations.
-- Security Guarantees:
--   - Uses transaction-local 'nagarsaathi.auth_sync' capability (is_local = true).
--   - Fails closed for all direct client/authenticated/anon queries.
--   - Protects id, created_at, role, email, and confirmed_at against user mutation.
--   - Preserves strict role immutability and defeats privilege escalation attempts.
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
`;

  await pg.exec(candidateMigration12);
  console.log('Candidate Migration 12 applied successfully.\n');

  let passCount = 0;
  let failCount = 0;

  function assertTest(name, condition, details = '') {
    if (condition) {
      console.log(`  PASS [✓] ${name}`);
      passCount++;
    } else {
      console.error(`  FAIL [✗] ${name} — ${details}`);
      failCount++;
    }
  }

  // --------------------------------------------------------------------------
  // TEST CASE 1: Citizen signup with email_confirmed_at IS NULL
  // --------------------------------------------------------------------------
  await pg.exec(`select set_config('request.jwt.claim.role', 'anon', false);`);
  const c1Id = '00000000-0000-4000-a000-000000000011';
  let tc1Success = false;
  try {
    await pg.query(`
      insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
      values ($1, 'citizen_null_confirm@example.in', '{"name":"Citizen Null","role":"citizen"}'::jsonb, null);
    `, [c1Id]);
    const res = await pg.query(`select * from public.users where id = $1;`, [c1Id]);
    tc1Success = res.rows.length === 1 && res.rows[0].confirmed_at === null && res.rows[0].role === 'citizen';
  } catch (err) {
    console.error('TC1 error:', err);
  }
  assertTest('Test Case 1: Citizen signup with email_confirmed_at IS NULL succeeds', tc1Success);

  // --------------------------------------------------------------------------
  // TEST CASE 2: Citizen signup with email_confirmed_at populated (or autoconfirmed by GoTrue)
  // --------------------------------------------------------------------------
  const c2Id = '00000000-0000-4000-a000-000000000012';
  let tc2Success = false;
  try {
    // 2a. Insert user with null
    await pg.query(`
      insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
      values ($1, 'citizen_autoconfirm@example.in', '{"name":"Citizen Auto","role":"citizen"}'::jsonb, null);
    `, [c2Id]);
    // 2b. GoTrue immediately updates email_confirmed_at (simulating mailer_autoconfirm: true)
    await pg.query(`
      update auth.users set email_confirmed_at = now() where id = $1;
    `, [c2Id]);
    const res = await pg.query(`select * from public.users where id = $1;`, [c2Id]);
    tc2Success = res.rows.length === 1 && res.rows[0].confirmed_at !== null && res.rows[0].role === 'citizen';
  } catch (err) {
    console.error('TC2 error:', err);
  }
  assertTest('Test Case 2: Citizen signup with email_confirmed_at populated / autoconfirmed succeeds', tc2Success);

  // --------------------------------------------------------------------------
  // TEST CASE 3: Contractor signup through the approved process
  // --------------------------------------------------------------------------
  const c3Id = '00000000-0000-4000-a000-000000000013';
  let tc3Success = false;
  try {
    await pg.query(`
      insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
      values ($1, 'contractor_signup@example.in', '{"name":"Apex Builders","role":"contractor"}'::jsonb, now());
    `, [c3Id]);
    const res = await pg.query(`select * from public.users where id = $1;`, [c3Id]);
    tc3Success = res.rows.length === 1 && res.rows[0].role === 'contractor' && res.rows[0].name === 'Apex Builders';
  } catch (err) {
    console.error('TC3 error:', err);
  }
  assertTest('Test Case 3: Contractor signup provisions profile with role = contractor', tc3Success);

  // --------------------------------------------------------------------------
  // TEST CASE 4: Ordinary authenticated user attempting to change their own confirmed_at
  // --------------------------------------------------------------------------
  // Simulate authenticated user context for c1Id
  await pg.exec(`
    select set_config('request.jwt.claim.role', 'authenticated', false);
    select set_config('request.jwt.claim.sub', '${c1Id}', false);
  `);
  let tc4Rejected = false;
  try {
    await pg.query(`update public.users set confirmed_at = now() where id = $1;`, [c1Id]);
  } catch (err) {
    tc4Rejected = err.code === '42501' && err.message.includes('confirmed_at is managed by auth system');
  }
  assertTest('Test Case 4: Authenticated user attempting to mutate own confirmed_at is rejected (42501)', tc4Rejected);

  // --------------------------------------------------------------------------
  // TEST CASE 5: Ordinary authenticated user attempting to change their own role
  // --------------------------------------------------------------------------
  let tc5Rejected = false;
  try {
    await pg.query(`update public.users set role = 'admin' where id = $1;`, [c1Id]);
  } catch (err) {
    tc5Rejected = err.code === '42501' && err.message.includes('privilege_escalation_attempt');
  }
  assertTest('Test Case 5: Authenticated user attempting to escalate role to admin is rejected (42501)', tc5Rejected);

  // --------------------------------------------------------------------------
  // TEST CASE 6: Ordinary authenticated user attempting to change their email
  // --------------------------------------------------------------------------
  let tc6Rejected = false;
  try {
    await pg.query(`update public.users set email = 'forged@example.in' where id = $1;`, [c1Id]);
  } catch (err) {
    tc6Rejected = err.code === '42501' && err.message.includes('email must be updated via auth flow');
  }
  assertTest('Test Case 6: Authenticated user attempting to mutate own email is rejected (42501)', tc6Rejected);

  // --------------------------------------------------------------------------
  // TEST CASE 7: Ordinary authenticated user attempting to change their ID
  // --------------------------------------------------------------------------
  let tc7Rejected = false;
  try {
    await pg.query(`update public.users set id = '00000000-0000-4000-a000-000000000099' where id = $1;`, [c1Id]);
  } catch (err) {
    tc7Rejected = err.code === '42501' && err.message.includes('user id is immutable');
  }
  assertTest('Test Case 7: Authenticated user attempting to mutate user id is rejected (42501)', tc7Rejected);

  // --------------------------------------------------------------------------
  // TEST CASE 8: Ordinary authenticated user attempting to change their creation timestamp
  // --------------------------------------------------------------------------
  let tc8Rejected = false;
  try {
    await pg.query(`update public.users set created_at = now() - interval '1 year' where id = $1;`, [c1Id]);
  } catch (err) {
    tc8Rejected = err.code === '42501' && err.message.includes('created_at is immutable');
  }
  assertTest('Test Case 8: Authenticated user attempting to mutate created_at is rejected (42501)', tc8Rejected);

  // --------------------------------------------------------------------------
  // TEST CASE 9: User attempting to modify another user's protected fields
  // --------------------------------------------------------------------------
  // c1Id is logged in, attempts to update c2Id's record
  let tc9Rejected = false;
  try {
    const res = await pg.query(`update public.users set name = 'Hacked Name', confirmed_at = now() where id = $1;`, [c2Id]);
    // Under RLS, 0 rows updated, or trigger throws
    tc9Rejected = res.affectedRows === 0;
  } catch (err) {
    tc9Rejected = true;
  }
  assertTest('Test Case 9: User attempting to modify another user protected fields is blocked (RLS/trigger)', tc9Rejected);

  // --------------------------------------------------------------------------
  // TEST CASE 10: Transaction rollback if profile provisioning fails
  // --------------------------------------------------------------------------
  await pg.exec(`select set_config('request.jwt.claim.role', 'anon', false);`);
  const c4Id = '00000000-0000-4000-a000-000000000014';
  let tc10Rollback = false;
  try {
    // Attempt to insert with a name that violates CHECK constraint (name between 2 and 120 chars)
    // Name is empty string "" which violates char_length(name) between 2 and 120
    await pg.query(`
      insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
      values ($1, 'invalid_name@example.in', '{"name":"","role":"citizen"}'::jsonb, now());
    `, [c4Id]);
  } catch (err) {
    // Profile insert failed check constraint; verify auth.users row was rolled back
    const authCheck = await pg.query(`select * from auth.users where id = $1;`, [c4Id]);
    const publicCheck = await pg.query(`select * from public.users where id = $1;`, [c4Id]);
    tc10Rollback = authCheck.rows.length === 0 && publicCheck.rows.length === 0;
  }
  assertTest('Test Case 10: Transaction rollback if profile provisioning fails (atomic consistency)', tc10Rollback);

  console.log('\n========================================================================');
  console.log(`VERIFICATION RESULT: ${passCount} / ${passCount + failCount} PASSED`);
  console.log('========================================================================\n');

  if (failCount > 0) {
    process.exit(1);
  }
}

runVerification().catch(err => {
  console.error('Fatal execution error:', err);
  process.exit(1);
});
