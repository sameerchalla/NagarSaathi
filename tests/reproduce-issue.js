const { PGlite } = require('@electric-sql/pglite');
const fs = require('fs');
const path = require('path');

async function test() {
  const pg = new PGlite();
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
      email_confirmed_at timestamptz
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

  console.log('Migrations applied cleanly.');

  // Set request context to anon (simulating POST /auth/v1/signup)
  await pg.exec(`select set_config('request.jwt.claim.role', 'anon', false);`);

  // Scenario 1: User signs up with confirm email OFF
  // GoTrue creates the user. When GoTrue has Confirm Email disabled:
  // In many GoTrue flows, GoTrue inserts the auth.user and immediately performs an update to set email_confirmed_at = now()
  const uid1 = '00000000-0000-4000-a000-000000000001';
  console.log('\n--- TEST CASE 1: GoTrue signup with email_confirmed_at update ---');
  await pg.query(`
    insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
    values ($1, 'citizen1@example.in', '{"name":"Test User","role":"citizen"}'::jsonb, null);
  `, [uid1]);
  console.log('Insert into auth.users succeeded.');

  try {
    console.log('Now simulating GoTrue updating email_confirmed_at...');
    await pg.query(`
      update auth.users set email_confirmed_at = now() where id = $1;
    `, [uid1]);
    console.log('Update succeeded!');
  } catch (err) {
    console.error('REPRODUCED FAILURE on auth.users update:');
    console.error('Error Code:', err.code);
    console.error('Message:', err.message);
  }

  // Scenario 2: What about when a user re-attempts signup or handle_new_user hits ON CONFLICT DO UPDATE?
  console.log('\n--- TEST CASE 2: User re-attempts signup or handle_new_user ON CONFLICT DO UPDATE ---');
  const uid2 = '00000000-0000-4000-a000-000000000002';
  await pg.query(`
    insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
    values ($1, 'citizen2@example.in', '{"name":"Test User 2","role":"citizen"}'::jsonb, null);
  `, [uid2]);

  // Now suppose handle_new_user runs with ON CONFLICT (id) DO UPDATE where confirmed_at changes or is evaluated:
  try {
    await pg.query(`
      insert into public.users (id, name, email, role, confirmed_at)
      values ($1, 'Test User 2 Updated', 'citizen2@example.in', 'citizen', now())
      on conflict (id) do update set
        name = coalesce(excluded.name, public.users.name),
        email = excluded.email,
        confirmed_at = coalesce(excluded.confirmed_at, public.users.confirmed_at),
        updated_at = pg_catalog.now();
    `, [uid2]);
    console.log('ON CONFLICT DO UPDATE succeeded.');
  } catch (err) {
    console.error('REPRODUCED FAILURE on public.users ON CONFLICT DO UPDATE:');
    console.error('Error Code:', err.code);
    console.error('Message:', err.message);
  }

  // Scenario 3: What if GoTrue inserts into auth.users with email_confirmed_at already set to now(),
  // but then an email confirmation token or auth hook or provider sync updates it?
  // Or what if a user signs up with email confirmation enabled, then confirms email by clicking link?
  console.log('\n--- TEST CASE 3: User confirms email via link (email_confirmed_at updated on auth.users) ---');
  const uid3 = '00000000-0000-4000-a000-000000000003';
  await pg.query(`
    insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
    values ($1, 'citizen3@example.in', '{"name":"Test User 3","role":"citizen"}'::jsonb, null);
  `, [uid3]);
  try {
    await pg.query(`
      update auth.users set email_confirmed_at = now() where id = $1;
    `, [uid3]);
    console.log('Update on confirm succeeded!');
  } catch (err) {
    console.error('REPRODUCED FAILURE on email confirmation:');
    console.error('Error Code:', err.code);
    console.error('Message:', err.message);
  }
}

test().catch(console.error);
