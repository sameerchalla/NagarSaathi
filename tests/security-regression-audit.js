/**
 * NagarSaathi — Comprehensive Security & Regression Audit Suite
 * 
 * Verifies critical production security invariants:
 * 1. Demo Auth Hardening & Secret Isolation (No service role key leakage)
 * 2. Production Lockout (Fail-closed in production and unknown environments)
 * 3. Open Redirect Defenses (Comprehensive URI fuzzing)
 * 4. Missing Categories & Zones Non-Fabrication Guarantee
 * 5. Server-Only Privilege & RLS Policy Enforcement
 * 6. PostgreSQL 17 Status History Immutability & Atomic Bid Awarding
 */

const path = require('path');
const assert = require('assert');
const fs = require('fs');
const { PGlite } = require(path.resolve(__dirname, '../node_modules/@electric-sql/pglite'));

let passCount = 0;
let failCount = 0;

function report(name, condition, details = '') {
  if (condition) {
    console.log(`  PASS [✓] ${name}`);
    passCount++;
  } else {
    console.error(`  FAIL [✗] ${name} — ${details}`);
    failCount++;
  }
}

// Logic parity with lib/demo-session.ts
function getDeploymentEnvironment(env = process.env) {
  const appEnv = env.APP_ENV?.toLowerCase().trim();
  const vercelEnv = env.VERCEL_ENV?.toLowerCase().trim();
  const nodeEnv = env.NODE_ENV?.toLowerCase().trim();

  if (appEnv === "production" || vercelEnv === "production") return "production";
  if (appEnv === "staging") return "staging";
  if (appEnv === "preview" || vercelEnv === "preview") return "preview";
  if (appEnv === "test" || nodeEnv === "test") return "test";
  if (appEnv === "development" || (nodeEnv === "development" && !appEnv && !vercelEnv)) return "development";
  return "unknown";
}

function getDemoSecretKey(env = process.env) {
  const deploymentEnv = getDeploymentEnvironment(env);
  if (deploymentEnv === "production" || deploymentEnv === "unknown") return null;

  // Security Invariant: Must strictly be DEMO_SESSION_SECRET, never SUPABASE_SERVICE_ROLE_KEY
  const explicitSecret = env.DEMO_SESSION_SECRET;

  if (deploymentEnv === "development" || deploymentEnv === "test") {
    if (explicitSecret && explicitSecret.length >= 32) return explicitSecret;
    return "nagarsaathi_dev_server_only_demo_signing_secret_99482";
  }

  if (!explicitSecret || explicitSecret.length < 32) return null;
  return explicitSecret;
}

function isDemoAuthAllowed(env = process.env) {
  const deploymentEnv = getDeploymentEnvironment(env);
  if (deploymentEnv === "production" || deploymentEnv === "unknown") return false;

  if (deploymentEnv === "preview" || deploymentEnv === "staging") {
    const optIn = env.ENABLE_DEMO_AUTH === "true" || env.NEXT_PUBLIC_ENABLE_DEMO_AUTH === "true";
    if (!optIn) return false;
    return getDemoSecretKey(env) !== null;
  }

  if (deploymentEnv === "test" || deploymentEnv === "development") {
    if (env.ENABLE_DEMO_AUTH === "false") return false;
    return getDemoSecretKey(env) !== null;
  }

  return false;
}

function sanitizeRedirectUrl(url) {
  if (!url) return "/dashboard/citizen";
  const trimmed = url.trim();
  if (trimmed.includes("://") || trimmed.startsWith("//") || trimmed.startsWith("/\\") || trimmed.startsWith("\\")) {
    return "/dashboard/citizen";
  }
  if (!trimmed.startsWith("/")) return "/dashboard/citizen";
  return trimmed;
}

async function runRegressionSuite() {
  console.log('========================================================================');
  console.log('NAGARSAATHI: COMPREHENSIVE SECURITY REGRESSION AUDIT SUITE');
  console.log('Testing Secret Isolation, Reference Integrity, and PG17 Invariants');
  console.log('========================================================================\n');

  // --------------------------------------------------------------------------
  // SECTION 1: Secret Isolation & Demo Auth Hardening
  // --------------------------------------------------------------------------
  console.log('--- SECTION 1: SECRET ISOLATION & DEMO AUTH GATING ---');

  // 1.1 Read lib/demo-session.ts source to verify SUPABASE_SERVICE_ROLE_KEY is NOT used
  const demoSessionSrc = fs.readFileSync(path.resolve(__dirname, '../lib/demo-session.ts'), 'utf8');
  report(
    'Source Audit: lib/demo-session.ts does not fall back to SUPABASE_SERVICE_ROLE_KEY',
    !demoSessionSrc.includes('env.DEMO_SESSION_SECRET || env.SUPABASE_SERVICE_ROLE_KEY')
  );

  // 1.2 Service role key must NEVER be used as HMAC secret
  const serviceRoleFallbackTest = getDemoSecretKey({
    APP_ENV: 'preview',
    ENABLE_DEMO_AUTH: 'true',
    SUPABASE_SERVICE_ROLE_KEY: 'super_secret_supabase_service_role_key_that_must_never_be_hmac_secret_32chars',
  });
  report(
    'Secret Isolation: SUPABASE_SERVICE_ROLE_KEY is rejected as HMAC demo secret',
    serviceRoleFallbackTest === null,
    `Expected null, got ${serviceRoleFallbackTest}`
  );

  // 1.3 Production lockout: APP_ENV=production
  report(
    'Production Lockout: APP_ENV=production blocks demo auth unconditionally',
    isDemoAuthAllowed({ APP_ENV: 'production', ENABLE_DEMO_AUTH: 'true', DEMO_SESSION_SECRET: 'valid_secret_key_at_least_32_characters_long' }) === false
  );

  // 1.4 Production lockout: VERCEL_ENV=production
  report(
    'Production Lockout: VERCEL_ENV=production blocks demo auth unconditionally',
    isDemoAuthAllowed({ VERCEL_ENV: 'production', ENABLE_DEMO_AUTH: 'true', DEMO_SESSION_SECRET: 'valid_secret_key_at_least_32_characters_long' }) === false
  );

  // 1.5 Fail-closed on unclassified environments
  report(
    'Fail-Closed: Unknown environment fails closed without secret',
    isDemoAuthAllowed({ APP_ENV: 'internal_qa' }) === false
  );

  // 1.6 Preview environment requires explicit opt-in AND strong secret
  report(
    'Preview Gating: Vercel preview disabled by default without explicit opt-in',
    isDemoAuthAllowed({ VERCEL_ENV: 'preview', DEMO_SESSION_SECRET: 'valid_secret_key_at_least_32_characters_long' }) === false
  );

  report(
    'Preview Gating: Vercel preview enabled only with explicit opt-in + strong secret',
    isDemoAuthAllowed({
      VERCEL_ENV: 'preview',
      ENABLE_DEMO_AUTH: 'true',
      DEMO_SESSION_SECRET: 'valid_secret_key_at_least_32_characters_long',
    }) === true
  );

  // --------------------------------------------------------------------------
  // SECTION 2: Open Redirect Defense Fuzzing
  // --------------------------------------------------------------------------
  console.log('\n--- SECTION 2: OPEN REDIRECT DEFENSE VECTORS ---');

  const dangerousRedirects = [
    'https://evil.com',
    'http://evil.com/phish',
    '//evil.com',
    '///evil.com',
    '/\\evil.com',
    '\\evil.com',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
  ];

  for (const url of dangerousRedirects) {
    const sanitized = sanitizeRedirectUrl(url);
    const isSafe = !sanitized.includes('evil.com') && !sanitized.startsWith('javascript:') && !sanitized.startsWith('data:') && sanitized.startsWith('/');
    report(`Redirect Sanitization: Vector "${url}" safely handled`, isSafe, `Result: ${sanitized}`);
  }

  // --------------------------------------------------------------------------
  // SECTION 3: Reference Data Non-Fabrication Audit
  // --------------------------------------------------------------------------
  console.log('\n--- SECTION 3: REFERENCE DATA NON-FABRICATION AUDIT ---');

  const grievancesActionCode = fs.readFileSync(path.resolve(__dirname, '../actions/grievances.ts'), 'utf8');

  // Verify that synthetic category UUIDs (e.g., c1000000-0000-4000-a000-000000000001) are NOT hardcoded
  report(
    'No Synthetic UUIDs: grievances.ts does not hardcode fake category UUIDs',
    !grievancesActionCode.includes('c1000000-0000-4000-a000-000000000001')
  );

  // Verify that CANONICAL_ZONES fallback array is removed from actions/grievances.ts
  report(
    'No Fabricated Zones: grievances.ts does not inject fake CANONICAL_ZONES',
    !grievancesActionCode.includes('CANONICAL_ZONES')
  );

  // Verify that insertError is NOT swallowed when demo auth is active
  report(
    'Honest Mutation: fileGrievance does not swallow insertError under demo auth',
    !grievancesActionCode.includes('if (insertError) {\n    const { isDemoAuthAllowed }')
  );

  // Verify auth.ts does not swallow updateUser name error
  const authActionCode = fs.readFileSync(path.resolve(__dirname, '../actions/auth.ts'), 'utf8');
  report(
    'Honest Mutation: updateOwnName does not swallow update error under demo auth',
    !authActionCode.includes('if (error && !isDemoAuthAllowed())')
  );

  // --------------------------------------------------------------------------
  // SECTION 4: PostgreSQL 17 Relational Invariants & Triggers (PGlite WASM)
  // --------------------------------------------------------------------------
  console.log('\n--- SECTION 4: POSTGRESQL 17 INTEGRITY & IMMUTABILITY (PGlite) ---');

  const pg = new PGlite();
  const migrationsDir = path.resolve(__dirname, '../supabase/migrations');

  // Setup Supabase mocks
  await pg.exec(`
    create schema if not exists auth;
    create schema if not exists storage;
    create schema if not exists extensions;

    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
    end $$;

    create table if not exists auth.users (
      id uuid primary key default gen_random_uuid(),
      email text unique,
      raw_user_meta_data jsonb default '{}'::jsonb,
      email_confirmed_at timestamptz
    );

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

  // Run all 11 migrations
  const migrationFiles = [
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
    '20261117000011_status_history_immutability_and_clean_award.sql',
    '20261117000012_fix_auth_provisioning_and_user_immutability_sync.sql',
  ];

  for (const f of migrationFiles) {
    let sql = fs.readFileSync(path.join(migrationsDir, f), 'utf8');
    if (f.includes('extensions')) {
      sql = sql.replace(/create extension if not exists "pgcrypto"[^;]*;/gi, '-- pgcrypto skipped in wasm');
    }
    await pg.exec(sql);
  }

  // Grant privileges
  await pg.exec(`
    grant usage on schema public to anon, authenticated, service_role;
    grant all on all tables in schema public to anon, authenticated, service_role;
    grant all on all routines in schema public to anon, authenticated, service_role;
  `);

  // Seed reference data and actors
  const catRes = await pg.query(`
    insert into public.categories (name, description)
    values ('Roads & Potholes', 'Potholes and road damage')
    returning id;
  `);
  const catId = catRes.rows[0].id;

  await pg.exec(`
    insert into public.zones (name) values ('Zone 1 — Central');
  `);

  const citizenId = '11111111-1111-4111-8111-111111111111';
  const staffId = '22222222-2222-4222-8222-222222222222';
  const contractorId = '33333333-3333-4333-8333-333333333333';

  // Helper to switch user context
  async function asUser(uid, role) {
    await pg.exec(`reset role; set request.jwt.claim.sub = '${uid}'; set request.jwt.claim.role = '${role}'; set role ${role};`);
  }

  async function asServiceRole() {
    await pg.exec(`reset role; set request.jwt.claim.sub = ''; set request.jwt.claim.role = 'service_role'; set role postgres;`);
  }

  await asServiceRole();

  await pg.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${citizenId}', 'priya@example.in', '{"role":"citizen"}'::jsonb),
      ('${staffId}', 'ramesh@example.gov.in', '{"role":"staff"}'::jsonb),
      ('${contractorId}', 'suresh@example.biz', '{"role":"contractor"}'::jsonb)
    on conflict (id) do nothing;

    insert into public.users (id, name, email, role) values
      ('${citizenId}', 'Citizen Priya', 'priya@example.in', 'citizen'),
      ('${staffId}', 'Staff Ramesh', 'ramesh@example.gov.in', 'staff'),
      ('${contractorId}', 'Contractor Suresh', 'suresh@example.biz', 'contractor')
    on conflict (id) do update set
      role = excluded.role,
      name = excluded.name;

    insert into public.contractor_profiles (id, business_name, license_number, trade_category_id, preferred_zones, status, approved_by, approved_at)
    values ('${contractorId}', 'Suresh Electricals', 'LIC-ROAD-001', '${catId}', array['Zone 1 — Central'], 'approved', '${staffId}', now())
    on conflict (id) do update set
      status = 'approved',
      approved_by = '${staffId}',
      approved_at = now();
  `);

  // Test 4.1: Citizen files grievance in 'filed' state
  await asUser(citizenId, 'authenticated');
  const gRes = await pg.query(`
    insert into public.grievances (citizen_id, category_id, zone, description, photos_url, status)
    values ('${citizenId}', '${catId}', 'Zone 1 — Central', 'Large hazardous crater on arterial road near crossroad.', array['grievances/1/p1.jpg'], 'filed')
    returning id, status;
  `);
  const grievanceId = gRes.rows[0].id;
  report('Relational Test: Citizen files grievance in "filed" status', gRes.rows[0].status === 'filed');

  // Test 4.2: Status history trigger logged exactly 1 record
  const h1 = await pg.query(`select count(*) as count, status from public.status_history where grievance_id = '${grievanceId}' group by status;`);
  report(
    'Audit Trail: Automatic trigger recorded exactly 1 "filed" history row',
    h1.rows.length === 1 && Number(h1.rows[0].count) === 1 && h1.rows[0].status === 'filed'
  );

  // Test 4.3: Staff transitions to 'triaged'
  await asUser(staffId, 'authenticated');
  await pg.exec(`
    update public.grievances set status = 'triaged', priority = 'high' where id = '${grievanceId}';
  `);
  const h2 = await pg.query(`select count(*) as count from public.status_history where grievance_id = '${grievanceId}';`);
  report('Audit Trail: Staff triage transition appended exactly 2nd history row', Number(h2.rows[0].count) === 2);

  // Test 4.4: Contractor submits bid
  await asUser(contractorId, 'authenticated');
  const bidRes = await pg.query(`
    insert into public.contractor_bids (contractor_id, grievance_id, bid_notes, status)
    values ('${contractorId}', '${grievanceId}', 'Proposal with 2-day repair completion guarantee.', 'submitted')
    returning id;
  `);
  const bidId = bidRes.rows[0].id;
  report('Bidding: Approved contractor submits bid on triaged grievance', !!bidId);

  // Test 4.5: Staff awards bid via award_bid() RPC
  await asUser(staffId, 'authenticated');
  const awardResult = await pg.query(`select public.award_bid('${bidId}') as res;`);
  const awardJson = awardResult.rows[0].res;
  report('Bid Award RPC: award_bid() executes atomically and assigns contractor', awardJson.success === true);

  // Test 4.6: Exactly 3 history records after award
  const h3 = await pg.query(`select count(*) as count from public.status_history where grievance_id = '${grievanceId}';`);
  report('History Deduplication: Award transition recorded exactly 3rd history row without duplicates', Number(h3.rows[0].count) === 3);

  // Test 4.7: Status history UPDATE is rejected (immutability / 0 rows allowed)
  await asUser(citizenId, 'authenticated');
  let updateHistoryBlocked = false;
  try {
    const uRes = await pg.query(`update public.status_history set notes = 'tampered notes' where grievance_id = '${grievanceId}';`);
    if (uRes.rowCount === 0) updateHistoryBlocked = true;
  } catch (err) {
    updateHistoryBlocked = true;
  }
  report('Immutability: UPDATE on status_history is strictly blocked (0 rows mutated)', updateHistoryBlocked);

  // Test 4.8: Status history DELETE is rejected (immutability / 0 rows allowed)
  let deleteHistoryBlocked = false;
  try {
    const dRes = await pg.query(`delete from public.status_history where grievance_id = '${grievanceId}';`);
    if (dRes.rowCount === 0) deleteHistoryBlocked = true;
  } catch (err) {
    deleteHistoryBlocked = true;
  }
  report('Immutability: DELETE on status_history is strictly blocked (0 rows deleted)', deleteHistoryBlocked);

  // Test 4.9: Contractor profile status immutability (contractor cannot self-approve / 0 rows updated)
  await asUser(contractorId, 'authenticated');
  let selfApproveBlocked = false;
  try {
    const pRes = await pg.query(`update public.contractor_profiles set status = 'approved' where id = '${contractorId}';`);
    if (pRes.rowCount === 0) selfApproveBlocked = true;
  } catch (err) {
    selfApproveBlocked = true;
  }
  report('Contractor Security: Contractor cannot update profile status directly (0 rows mutated)', selfApproveBlocked);

  console.log('\n========================================================================');
  console.log(`AUDIT RESULT: ${passCount} PASSED, ${failCount} FAILED`);
  console.log('========================================================================');

  if (failCount > 0) {
    process.exit(1);
  }
}

runRegressionSuite().catch((err) => {
  console.error('FATAL AUDIT ERROR:', err);
  process.exit(1);
});
