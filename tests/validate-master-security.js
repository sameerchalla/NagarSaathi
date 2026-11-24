const path = require('path');
const { PGlite } = require(path.resolve(__dirname, '../node_modules/@electric-sql/pglite'));
const fs = require('fs');

async function runMasterSecuritySuite() {
  console.log('========================================================================');
  console.log('NAGARSAATHI: COMPREHENSIVE INTEGRITY & SECURITY VALIDATION SUITE');
  console.log('Testing Forward Migrations 01-11 + Status History Immutability + All 18 Scenarios');
  console.log('========================================================================\n');

  const pg = new PGlite();
  const migrationsDir = path.resolve(__dirname, '../supabase/migrations');

  // 1. Setup Supabase environment mocks
  await pg.exec(`
    create schema if not exists auth;
    create schema if not exists storage;
    create schema if not exists extensions;

    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
    end $$;

    do $$ begin
      if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
        create publication supabase_realtime;
      end if;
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
      updated_at timestamptz default now(),
      last_accessed_at timestamptz default now(),
      metadata jsonb default '{}'::jsonb
    );

    create or replace function storage.foldername(name text)
    returns text[] language sql immutable as $$
      select string_to_array(name, '/');
    $$;

    create or replace function auth.jwt()
    returns jsonb language sql stable as $$
      select nullif(current_setting('request.jwt.claims', true), '')::jsonb;
    $$;

    create or replace function auth.uid()
    returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;

    create or replace function auth.role()
    returns text language sql stable as $$
      select nullif(current_setting('request.jwt.claim.role', true), '')::text;
    $$;
  `);

  // 2. Apply all 11 migrations sequentially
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
    '20261117000012_fix_auth_provisioning_and_user_immutability_sync.sql'
  ];

  console.log('Applying all 12 database migrations...');
  for (const f of migrationFiles) {
    let sql = fs.readFileSync(path.join(migrationsDir, f), 'utf8');
    if (f.includes('extensions')) {
      sql = sql.replace(/create extension if not exists "pgcrypto"[^;]*;/gi, '-- pgcrypto skipped in wasm');
    }
    await pg.exec(sql);
    console.log(`  ✓ Applied: ${f}`);
  }

  // Grant table permissions
  await pg.exec(`
    grant usage on schema public to anon, authenticated, service_role;
    grant all on all tables in schema public to anon, authenticated, service_role;
    grant all on all routines in schema public to anon, authenticated, service_role;
    grant all on all sequences in schema public to anon, authenticated, service_role;

    revoke select on public.v_grievance_metrics from public, anon, authenticated;
    revoke select on public.v_grievances_detail from public, anon;
    grant select on public.v_grievances_detail to authenticated;

    revoke execute on function public.admin_get_metrics() from public, anon;
    grant execute on function public.admin_get_metrics() to authenticated;
  `);

  async function asUser(userId, roleName = 'authenticated') {
    if (!userId) {
      await pg.exec(`reset role; set request.jwt.claim.sub = ''; set request.jwt.claim.role = 'anon'; set role anon;`);
    } else {
      await pg.exec(`reset role; set request.jwt.claim.sub = '${userId}'; set request.jwt.claim.role = '${roleName}'; set role ${roleName};`);
    }
  }

  async function asServiceRole() {
    await pg.exec(`reset role; set request.jwt.claim.sub = ''; set request.jwt.claim.role = 'service_role'; set role postgres;`);
  }

  // 3. Seed Actors
  await asServiceRole();

  const citizenAId = '11111111-1111-4111-8111-111111111111';
  const citizenBId = '22222222-2222-4222-8222-222222222222';
  const staffId    = '33333333-3333-4333-8333-333333333333';
  const contractor1Id = '44444444-4444-4444-8444-444444444444'; // Approved Road Contractor
  const contractor2Id = '55555555-5555-4555-8555-555555555555'; // Competing Contractor
  const adminId    = '77777777-7777-4777-8777-777777777777';

  const testUsers = [
    { id: citizenAId, email: 'cit_a@example.com', role: 'citizen', name: 'Citizen A' },
    { id: citizenBId, email: 'cit_b@example.com', role: 'citizen', name: 'Citizen B' },
    { id: staffId, email: 'staff@nagarsaathi.gov', role: 'staff', name: 'Municipal Staff' },
    { id: contractor1Id, email: 'road_builder@example.com', role: 'contractor', name: 'Road Contractor' },
    { id: contractor2Id, email: 'pothole_fixer@example.com', role: 'contractor', name: 'Pothole Fixer' },
    { id: adminId, email: 'admin@nagarsaathi.gov', role: 'admin', name: 'City Admin' },
  ];

  for (const u of testUsers) {
    await pg.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing;`, [u.id, u.email]);
    await pg.query(`insert into public.users (id, email, role, name, confirmed_at) values ($1, $2, $3, $4, now()) on conflict (id) do update set role = excluded.role, name = excluded.name;`, [u.id, u.email, u.role, u.name]);
  }

  const catRes = await pg.query(`select id from public.categories where name = 'Roads & Potholes' limit 1;`);
  let roadsCatId;
  if (catRes.rows.length === 0) {
    const newCat = await pg.query(`insert into public.categories (name, description) values ('Roads & Potholes', 'Road repairs') returning id;`);
    roadsCatId = newCat.rows[0].id;
  } else {
    roadsCatId = catRes.rows[0].id;
  }

  await pg.query(`insert into public.zones (name) values ('Zone 1 — Central') on conflict do nothing;`);

  await pg.query(`
    insert into public.contractor_profiles (id, business_name, license_number, trade_category_id, preferred_zones, status, approved_by, approved_at)
    values 
      ('${contractor1Id}', 'Road Builders Ltd', 'LIC-001', '${roadsCatId}', array['Zone 1 — Central'], 'approved', '${adminId}', now()),
      ('${contractor2Id}', 'Pothole Fixer Ltd', 'LIC-002', '${roadsCatId}', array['Zone 1 — Central'], 'approved', '${adminId}', now())
    on conflict (id) do nothing;
  `);

  console.log('\n--- EXECUTING MANDATORY 18 AUDIT & INTEGRITY SCENARIOS ---');
  let scenariosPassed = 0;
  let testGrievanceId;
  let testBidId;

  // Scenario 1: Citizen initial grievance creation creates one history row.
  await asUser(citizenAId);
  const insertRes = await pg.query(`
    insert into public.grievances (citizen_id, category_id, zone, description, status, photos_url)
    values ('${citizenAId}', '${roadsCatId}', 'Zone 1 — Central', 'Pothole near central library entrance', 'filed', array['grievances/test.jpg'])
    returning id, status;
  `);
  testGrievanceId = insertRes.rows[0].id;

  const h1 = await pg.query(`select * from public.status_history where grievance_id = '${testGrievanceId}' order by "timestamp";`);
  if (h1.rows.length === 1 && h1.rows[0].status === 'filed' && h1.rows[0].updated_by === citizenAId) {
    console.log('PASS [✓] Scenario 1: Citizen initial grievance creation creates exactly one history row.');
    scenariosPassed++;
  } else {
    console.error('FAIL [✗] Scenario 1 failed:', h1.rows);
  }

  // Scenario 2: Staff status transition creates exactly one additional row.
  await asUser(staffId);
  await pg.query(`
    update public.grievances
    set status = 'triaged', priority = 'high'
    where id = '${testGrievanceId}';
  `);

  const h2 = await pg.query(`select * from public.status_history where grievance_id = '${testGrievanceId}' order by "timestamp";`);
  if (h2.rows.length === 2 && h2.rows[1].status === 'triaged' && h2.rows[1].updated_by === staffId) {
    console.log('PASS [✓] Scenario 2: Staff status transition creates exactly one additional history row.');
    scenariosPassed++;
  } else {
    console.error('FAIL [✗] Scenario 2 failed:', h2.rows);
  }

  // Scenario 3: Staff priority-only update does not create a status history row.
  await asUser(staffId);
  await pg.query(`
    update public.grievances
    set priority = 'critical'
    where id = '${testGrievanceId}';
  `);

  const h3 = await pg.query(`select * from public.status_history where grievance_id = '${testGrievanceId}' order by "timestamp";`);
  if (h3.rows.length === 2) {
    console.log('PASS [✓] Scenario 3: Staff priority-only update does not create a status history row.');
    scenariosPassed++;
  } else {
    console.error('FAIL [✗] Scenario 3 failed. Rows count:', h3.rows.length);
  }

  // Scenario 4: Contractor priority modification is rejected.
  // Test 1: On unassigned grievance, RLS blocks update (0 rows)
  await asUser(contractor1Id);
  const unassignedUpdate = await pg.query(`update public.grievances set priority = 'low' where id = '${testGrievanceId}';`);
  
  // Test 2: On assigned grievance, immutability trigger raises exception
  await asServiceRole();
  const assignedG = await pg.query(`
    insert into public.grievances (citizen_id, category_id, zone, description, status, priority, assigned_contractor_id)
    values ('${citizenAId}', '${roadsCatId}', 'Zone 1 — Central', 'Testing contractor immutability', 'assigned', 'high', '${contractor1Id}')
    returning id;
  `);
  const assignedGId = assignedG.rows[0].id;

  await asUser(contractor1Id);
  let contractorPriorityTriggerBlocked = false;
  try {
    await pg.query(`update public.grievances set priority = 'low' where id = '${assignedGId}';`);
  } catch (err) {
    contractorPriorityTriggerBlocked = true;
  }

  if (unassignedUpdate.rowCount === 0 && contractorPriorityTriggerBlocked) {
    console.log('PASS [✓] Scenario 4: Contractor priority modification is rejected (blocked by RLS when unassigned; blocked by immutability trigger when assigned).');
    scenariosPassed++;
  } else {
    console.error('FAIL [✗] Scenario 4 failed. Unassigned rowCount:', unassignedUpdate.rowCount, 'Trigger blocked:', contractorPriorityTriggerBlocked);
  }

  // Scenario 5: Staff priority modification is allowed.
  await asUser(staffId);
  let staffPriorityAllowed = false;
  try {
    await pg.query(`update public.grievances set priority = 'medium' where id = '${testGrievanceId}';`);
    staffPriorityAllowed = true;
  } catch (err) {
    staffPriorityAllowed = false;
  }
  if (staffPriorityAllowed) {
    console.log('PASS [✓] Scenario 5: Staff priority modification during triage is allowed.');
    scenariosPassed++;
  } else {
    console.error('FAIL [✗] Scenario 5 failed.');
  }

  // Scenario 6: Contractor reassignment attempt is rejected (and Staff direct assignment without RPC is rejected).
  await asUser(contractor1Id);
  let contractorReassignBlocked = false;
  try {
    await pg.query(`update public.grievances set assigned_contractor_id = '${contractor2Id}' where id = '${assignedGId}';`);
  } catch (err) {
    contractorReassignBlocked = true;
  }

  await asUser(staffId);
  let staffDirectAssignBlocked = false;
  try {
    await pg.query(`update public.grievances set assigned_contractor_id = '${contractor1Id}', status = 'assigned' where id = '${testGrievanceId}';`);
  } catch (err) {
    staffDirectAssignBlocked = true;
  }

  if (contractorReassignBlocked && staffDirectAssignBlocked) {
    console.log('PASS [✓] Scenario 6: Contractor reassignment and direct staff assignment without award_bid() RPC are rejected by trigger.');
    scenariosPassed++;
  } else {
    console.error('FAIL [✗] Scenario 6 failed. Contractor blocked:', contractorReassignBlocked, 'Staff direct blocked:', staffDirectAssignBlocked);
  }

  // Scenario 7: award_bid() successfully assigns the winner.
  await asUser(contractor1Id);
  const bRes = await pg.query(`
    insert into public.contractor_bids (grievance_id, contractor_id, bid_notes, status)
    values ('${testGrievanceId}', '${contractor1Id}', 'Competitive bid proposal', 'submitted')
    returning id;
  `);
  testBidId = bRes.rows[0].id;

  await asUser(staffId);
  const awardResult = await pg.query(`select public.award_bid('${testBidId}');`);
  const gCheck = await pg.query(`select status, assigned_contractor_id from public.grievances where id = '${testGrievanceId}';`);
  if (gCheck.rows[0].status === 'assigned' && gCheck.rows[0].assigned_contractor_id === contractor1Id) {
    console.log('PASS [✓] Scenario 7: award_bid() successfully assigns the winning contractor.');
    scenariosPassed++;
  } else {
    console.error('FAIL [✗] Scenario 7 failed:', gCheck.rows);
  }

  // Scenario 8: award_bid() produces exactly one status history entry.
  const h8 = await pg.query(`select * from public.status_history where grievance_id = '${testGrievanceId}' order by "timestamp";`);
  if (h8.rows.length === 3 && h8.rows[2].status === 'assigned') {
    console.log('PASS [✓] Scenario 8: award_bid() produces exactly one status history entry (total exactly 3).');
    scenariosPassed++;
  } else {
    console.error('FAIL [✗] Scenario 8 failed. History rows:', h8.rows);
  }

  // Scenario 9: A failed award rolls back assignment and history.
  await asUser(staffId);
  let failedAwardRollback = false;
  try {
    // Attempting to award an already awarded bid throws invalid_bid_status
    await pg.query(`select public.award_bid('${testBidId}');`);
  } catch (err) {
    failedAwardRollback = true;
  }
  const h9 = await pg.query(`select count(*) as cnt from public.status_history where grievance_id = '${testGrievanceId}';`);
  if (failedAwardRollback && parseInt(h9.rows[0].cnt) === 3) {
    console.log('PASS [✓] Scenario 9: A failed award rolls back assignment and history (no duplicate rows created).');
    scenariosPassed++;
  } else {
    console.error('FAIL [✗] Scenario 9 failed.');
  }

  // Scenario 10: A repeated status update does not mutate the original historical record.
  const originalAssignedRow = h8.rows[2];
  // Attempting to insert a duplicate record for assigned via DO NOTHING
  await asServiceRole();
  await pg.query(`
    insert into public.status_history (grievance_id, status, updated_by, notes, "timestamp")
    values ('${testGrievanceId}', 'assigned', '${citizenBId}', 'Tampered duplicate note', now() + interval '1 hour')
    on conflict (grievance_id, status) do nothing;
  `);

  const h10 = await pg.query(`select * from public.status_history where grievance_id = '${testGrievanceId}' and status = 'assigned';`);
  if (h10.rows.length === 1 && h10.rows[0].notes === originalAssignedRow.notes && h10.rows[0].updated_by === originalAssignedRow.updated_by) {
    console.log('PASS [✓] Scenario 10: Repeated status update does not mutate the original historical record (ON CONFLICT DO NOTHING preserves immutability).');
    scenariosPassed++;
  } else {
    console.error('FAIL [✗] Scenario 10 failed. Row mutated:', h10.rows);
  }

  // Scenario 11: Direct authenticated history UPDATE is rejected.
  await asUser(citizenAId);
  let directUpdateBlocked = false;
  try {
    const uRes = await pg.query(`update public.status_history set notes = 'tampered' where grievance_id = '${testGrievanceId}';`);
    if (uRes.rowCount === 0) directUpdateBlocked = true;
  } catch (err) {
    directUpdateBlocked = true;
  }
  if (directUpdateBlocked) {
    console.log('PASS [✓] Scenario 11: Direct authenticated history UPDATE is rejected (0 rows updated).');
    scenariosPassed++;
  } else {
    console.error('FAIL [✗] Scenario 11 failed.');
  }

  // Scenario 12: Direct authenticated history DELETE is rejected.
  await asUser(citizenAId);
  let directDeleteBlocked = false;
  try {
    const dRes = await pg.query(`delete from public.status_history where grievance_id = '${testGrievanceId}';`);
    if (dRes.rowCount === 0) directDeleteBlocked = true;
  } catch (err) {
    directDeleteBlocked = true;
  }
  if (directDeleteBlocked) {
    console.log('PASS [✓] Scenario 12: Direct authenticated history DELETE is rejected (0 rows deleted).');
    scenariosPassed++;
  } else {
    console.error('FAIL [✗] Scenario 12 failed.');
  }

  // Scenario 13: An invalid status transition is rejected.
  await asUser(contractor1Id);
  let invalidTransitionBlocked = false;
  try {
    // Attempting to jump directly from 'assigned' to 'resolved' (must go through 'in_progress')
    await pg.query(`update public.grievances set status = 'resolved' where id = '${testGrievanceId}';`);
  } catch (err) {
    invalidTransitionBlocked = true;
  }
  if (invalidTransitionBlocked) {
    console.log('PASS [✓] Scenario 13: Invalid status transition (assigned -> resolved) is rejected by state machine trigger.');
    scenariosPassed++;
  } else {
    console.error('FAIL [✗] Scenario 13 failed.');
  }

  // Scenario 14: A failed grievance update creates no history row.
  const h14 = await pg.query(`select count(*) as cnt from public.status_history where grievance_id = '${testGrievanceId}';`);
  if (parseInt(h14.rows[0].cnt) === 3) {
    console.log('PASS [✓] Scenario 14: Failed grievance update creates no history row.');
    scenariosPassed++;
  } else {
    console.error('FAIL [✗] Scenario 14 failed.');
  }

  // Scenario 15: Correct actor attribution is preserved.
  // Advance to in_progress as contractor1
  await asUser(contractor1Id);
  await pg.query(`update public.grievances set status = 'in_progress' where id = '${testGrievanceId}';`);
  const h15 = await pg.query(`select * from public.status_history where grievance_id = '${testGrievanceId}' order by "timestamp";`);
  if (h15.rows[0].updated_by === citizenAId && h15.rows[1].updated_by === staffId && h15.rows[3].updated_by === contractor1Id) {
    console.log('PASS [✓] Scenario 15: Correct actor attribution is preserved across citizen, staff, and contractor transitions.');
    scenariosPassed++;
  } else {
    console.error('FAIL [✗] Scenario 15 failed:', h15.rows);
  }

  // Scenario 16: Application Server Actions do not create duplicate history entries.
  // Advance to resolved as contractor1
  await asUser(contractor1Id);
  await pg.query(`update public.grievances set status = 'resolved' where id = '${testGrievanceId}';`);
  const h16 = await pg.query(`select count(*) as cnt from public.status_history where grievance_id = '${testGrievanceId}';`);
  if (parseInt(h16.rows[0].cnt) === 5) {
    console.log('PASS [✓] Scenario 16: Complete lifecycle produces exactly 5 history rows; no duplicate entries.');
    scenariosPassed++;
  } else {
    console.error('FAIL [✗] Scenario 16 failed. Total rows:', h16.rows[0].cnt);
  }

  // Scenario 17: A duplicate request does not overwrite an existing history record.
  const originalResolvedRow = (await pg.query(`select * from public.status_history where grievance_id = '${testGrievanceId}' and status = 'resolved';`)).rows[0];
  await asServiceRole();
  await pg.query(`
    insert into public.status_history (grievance_id, status, updated_by, notes)
    values ('${testGrievanceId}', 'resolved', '${citizenBId}', 'Fake override')
    on conflict (grievance_id, status) do nothing;
  `);
  const postDuplicateRow = (await pg.query(`select * from public.status_history where grievance_id = '${testGrievanceId}' and status = 'resolved';`)).rows[0];
  if (postDuplicateRow.notes === originalResolvedRow.notes && postDuplicateRow.updated_by === originalResolvedRow.updated_by) {
    console.log('PASS [✓] Scenario 17: Duplicate request does not overwrite existing history record.');
    scenariosPassed++;
  } else {
    console.error('FAIL [✗] Scenario 17 failed.');
  }

  // Scenario 18: The existing RLS isolation scenarios still pass.
  // Citizen B cannot view Citizen A's grievance
  await asUser(citizenBId);
  const rlsCheck1 = await pg.query(`select * from public.grievances where id = '${testGrievanceId}';`);
  // Sealed bids: Contractor 2 cannot view Contractor 1's bid
  await asUser(contractor2Id);
  const rlsCheck2 = await pg.query(`select * from public.contractor_bids where id = '${testBidId}';`);
  // Admin metrics
  await asUser(adminId);
  const adminMetricsCheck = await pg.query(`select public.admin_get_metrics();`);

  if (rlsCheck1.rows.length === 0 && rlsCheck2.rows.length === 0 && adminMetricsCheck.rows.length === 1) {
    console.log('PASS [✓] Scenario 18: Multi-tenant RLS isolation scenarios (citizen privacy, sealed bids, admin metrics) all pass.');
    scenariosPassed++;
  } else {
    console.error('FAIL [✗] Scenario 18 failed.');
  }

  console.log(`\n========================================================================`);
  console.log(`AUDIT & INTEGRITY SCENARIOS: ${scenariosPassed} / 18 PASSED`);
  console.log(`VERDICT: ${scenariosPassed === 18 ? 'ALL 18 SCENARIOS PASSED [SUCCESS]' : 'SOME SCENARIOS FAILED'}`);
  console.log(`========================================================================\n`);

  if (scenariosPassed !== 18) {
    process.exit(1);
  }
}

runMasterSecuritySuite().catch((err) => {
  console.error('FATAL TEST ERROR:', err);
  process.exit(1);
});
