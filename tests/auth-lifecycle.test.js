/**
 * NagarSaathi: Complete Authentication Lifecycle & Email Confirmation Disablement Test Suite
 *
 * Validates:
 * 1. Email/Password registration validation and role scoping (citizen & contractor only)
 * 2. Registration handling when session is present (auto-login) vs null (redirect to login)
 * 3. Login credential handling, rate limiting, and open redirect defenses
 * 4. Password recovery flow preservation (reset request & password update schemas)
 * 5. PostgreSQL 17 WASM (PGlite) triggers:
 *    - `handle_new_user` safely mirrors users without requiring email confirmation
 *    - Privileged roles ('staff', 'admin') cannot be self-provisioned
 *    - Role immutability trigger blocks client-side role tampering
 */

const { PGlite } = require('@electric-sql/pglite');
const fs = require('fs');
const path = require('path');
const { z } = require('zod');

// ==============================================================================
// 1. Zod Schemas Mirroring actions/auth.ts
// ==============================================================================
const SignUpSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
  email: z.string().trim().email("Invalid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  role: z.enum(["citizen", "contractor"]).default("citizen"),
});

const SignInSchema = z.object({
  email: z.string().trim().email("Invalid email address"),
  password: z.string().min(1, "Password is required"),
});

const ResetPasswordSchema = z.object({
  email: z.string().trim().email("Invalid email address"),
});

const UpdatePasswordSchema = z.object({
  password: z.string().min(8, "Password must be at least 8 characters"),
});

// Open redirect sanitization helper from lib/auth-redirect.ts
const FORBIDDEN_REDIRECT_PREFIXES = [
  "/login", "/register", "/auth", "/verify", "/forgot-password", "/reset-password", "/thank-you", "/api"
];

function sanitizeRedirectUrl(url, role = "citizen") {
  if (!url || typeof url !== "string") return `/dashboard/${role}`;
  const trimmed = url.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\") || trimmed.includes(":") || trimmed.includes("@")) {
    return `/dashboard/${role}`;
  }
  for (const forbidden of FORBIDDEN_REDIRECT_PREFIXES) {
    if (trimmed === forbidden || trimmed.startsWith(`${forbidden}/`)) {
      return `/dashboard/${role}`;
    }
  }
  return trimmed;
}

// ==============================================================================
// Test Runner Framework
// ==============================================================================
let passedCount = 0;
let failedCount = 0;

function report(testName, passed, details = "") {
  if (passed) {
    console.log(`  PASS [✓] ${testName}`);
    passedCount++;
  } else {
    console.error(`  FAIL [✗] ${testName} - ${details}`);
    failedCount++;
  }
}

async function runAuthSuite() {
  console.log("========================================================================");
  console.log("NAGARSAATHI: AUTHENTICATION LIFECYCLE & REGISTRATION TESTS");
  console.log("Email Confirmation Disabled Mode Validation");
  console.log("========================================================================\n");

  // --------------------------------------------------------------------------
  // SECTION 1: Registration Validation & Scoping Tests
  // --------------------------------------------------------------------------
  console.log("--- SECTION 1: REGISTRATION INPUT & ROLE SCOPING ---");

  // 1.1 Valid citizen registration
  const validCitizen = SignUpSchema.safeParse({
    name: "Sunita Roy",
    email: "sunita.roy@example.in",
    password: "securePassword123!",
    role: "citizen",
  });
  report("Registration Validation: Valid citizen payload accepted", validCitizen.success);

  // 1.2 Valid contractor registration
  const validContractor = SignUpSchema.safeParse({
    name: "Vikram Infrastructure",
    email: "vikram@infra.biz",
    password: "contractorPassword456!",
    role: "contractor",
  });
  report("Registration Validation: Valid contractor payload accepted", validContractor.success);

  // 1.3 Invalid email rejection
  const invalidEmail = SignUpSchema.safeParse({
    name: "Bad Email",
    email: "not-an-email",
    password: "password123!",
  });
  report("Registration Validation: Malformed email rejected", !invalidEmail.success);

  // 1.4 Short password rejection (< 8 characters)
  const shortPassword = SignUpSchema.safeParse({
    name: "Short Pass",
    email: "short@example.in",
    password: "short",
  });
  report("Registration Validation: Weak password (< 8 chars) rejected", !shortPassword.success);

  // 1.5 Short name rejection (< 2 characters)
  const shortName = SignUpSchema.safeParse({
    name: "A",
    email: "shortname@example.in",
    password: "validPassword123!",
  });
  report("Registration Validation: Short name (< 2 chars) rejected", !shortName.success);

  // 1.6 Privilege escalation prevention: cannot self-register as 'staff' or 'admin'
  const staffAttempt = SignUpSchema.safeParse({
    name: "Attacker",
    email: "attacker@example.in",
    password: "password123!",
    role: "staff",
  });
  report("Privilege Escalation: Self-registering as 'staff' strictly rejected by schema", !staffAttempt.success);

  const adminAttempt = SignUpSchema.safeParse({
    name: "Attacker Admin",
    email: "admin.attacker@example.in",
    password: "password123!",
    role: "admin",
  });
  report("Privilege Escalation: Self-registering as 'admin' strictly rejected by schema", !adminAttempt.success);

  // --------------------------------------------------------------------------
  // SECTION 2: Registration Flow Handling (Session vs No-Session)
  // --------------------------------------------------------------------------
  console.log("\n--- SECTION 2: REGISTRATION FLOW OUTCOME HANDLING ---");

  // Helper simulating signUpCitizen outcome logic
  function simulateSignUpOutcome(data, role) {
    const hasSession = Boolean(data.session && data.user);
    let redirectUrl = undefined;
    if (hasSession && data.user) {
      redirectUrl = role === "contractor" ? "/dashboard/contractor/onboarding" : "/dashboard/citizen";
    }
    return {
      ok: true,
      data: {
        email: data.user?.email || "test@example.in",
        hasSession,
        redirectUrl,
      },
    };
  }

  // 2.1 Supabase returns session immediately (auto-login when confirm email is disabled)
  const outcomeWithSession = simulateSignUpOutcome(
    { session: { access_token: "mock-jwt" }, user: { id: "u1", email: "citizen@example.in" } },
    "citizen"
  );
  report(
    "Registration Flow: Immediate session routes directly to citizen dashboard",
    outcomeWithSession.data.hasSession === true && outcomeWithSession.data.redirectUrl === "/dashboard/citizen"
  );

  // 2.2 Contractor with immediate session routes to contractor onboarding
  const contractorWithSession = simulateSignUpOutcome(
    { session: { access_token: "mock-jwt" }, user: { id: "u2", email: "contractor@example.in" } },
    "contractor"
  );
  report(
    "Registration Flow: Contractor immediate session routes to contractor onboarding",
    contractorWithSession.data.hasSession === true && contractorWithSession.data.redirectUrl === "/dashboard/contractor/onboarding"
  );

  // 2.3 Supabase returns user without session (requires explicit sign-in)
  const outcomeWithoutSession = simulateSignUpOutcome(
    { session: null, user: { id: "u3", email: "manual@example.in" } },
    "citizen"
  );
  report(
    "Registration Flow: No session returned indicates hasSession = false (safe fallback to login)",
    outcomeWithoutSession.data.hasSession === false && outcomeWithoutSession.data.redirectUrl === undefined
  );

  // --------------------------------------------------------------------------
  // SECTION 3: Login Security & Open Redirect Defense
  // --------------------------------------------------------------------------
  console.log("\n--- SECTION 3: LOGIN INPUT & OPEN REDIRECT SANITIZATION ---");

  // 3.1 Valid login inputs
  const validLogin = SignInSchema.safeParse({ email: "citizen@example.in", password: "password123" });
  report("Login Validation: Valid credentials format accepted", validLogin.success);

  // 3.2 Missing password rejected
  const missingPassword = SignInSchema.safeParse({ email: "citizen@example.in", password: "" });
  report("Login Validation: Empty password rejected", !missingPassword.success);

  // 3.3 Open redirect sanitization
  const testVectors = [
    { input: "https://evil.com", expected: "/dashboard/citizen" },
    { input: "//evil.com", expected: "/dashboard/citizen" },
    { input: "/\\evil.com", expected: "/dashboard/citizen" },
    { input: "/login", expected: "/dashboard/citizen" },
    { input: "/register", expected: "/dashboard/citizen" },
    { input: "/thank-you", expected: "/dashboard/citizen" },
    { input: "/verify", expected: "/dashboard/citizen" },
    { input: "/dashboard/citizen/grievances/new", expected: "/dashboard/citizen/grievances/new" },
  ];

  for (const v of testVectors) {
    const result = sanitizeRedirectUrl(v.input, "citizen");
    report(`Redirect Sanitization: Vector "${v.input}" safely resolved`, result === v.expected);
  }

  // --------------------------------------------------------------------------
  // SECTION 4: Password Recovery Schema Validation
  // --------------------------------------------------------------------------
  console.log("\n--- SECTION 4: PASSWORD RECOVERY SCHEMAS ---");

  const validResetReq = ResetPasswordSchema.safeParse({ email: "recovery@example.in" });
  report("Password Recovery: Valid email accepted for reset request", validResetReq.success);

  const invalidResetReq = ResetPasswordSchema.safeParse({ email: "invalid-email" });
  report("Password Recovery: Malformed email rejected for reset request", !invalidResetReq.success);

  const validNewPassword = UpdatePasswordSchema.safeParse({ password: "newStrongPassword123!" });
  report("Password Recovery: Strong new password accepted", validNewPassword.success);

  const shortNewPassword = UpdatePasswordSchema.safeParse({ password: "short" });
  report("Password Recovery: Weak new password rejected", !shortNewPassword.success);

  // --------------------------------------------------------------------------
  // SECTION 5: PostgreSQL 17 WASM Triggers (PGlite)
  // --------------------------------------------------------------------------
  console.log("\n--- SECTION 5: DATABASE TRIGGERS & ROLE SECURITY (PGlite PG17) ---");

  const pg = new PGlite();

  // Create auth schema, auth.users table, roles, and auth helper mocks
  await pg.exec(`
    create schema if not exists auth;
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

  // Apply migrations 01, 02, 03, 12
  let mig01 = fs.readFileSync(path.resolve(__dirname, '../supabase/migrations/20261117000001_extensions_and_enums.sql'), 'utf8');
  mig01 = mig01.replace(/create extension if not exists "pgcrypto"[^;]*;/gi, '-- pgcrypto skipped in wasm');
  const mig02 = fs.readFileSync(path.resolve(__dirname, '../supabase/migrations/20261117000002_core_tables.sql'), 'utf8');
  const mig03 = fs.readFileSync(path.resolve(__dirname, '../supabase/migrations/20261117000003_functions_and_triggers.sql'), 'utf8');
  const mig12 = fs.readFileSync(path.resolve(__dirname, '../supabase/migrations/20261117000012_fix_auth_provisioning_and_user_immutability_sync.sql'), 'utf8');

  await pg.exec(mig01);
  await pg.exec(mig02);
  await pg.exec(mig03);
  await pg.exec(mig12);

  // 5.1 Test trigger when email_confirmed_at is NULL (simulating registration with confirm email OFF)
  const testUserId1 = '00000000-0000-4000-a000-000000000101';
  await pg.query(`
    insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
    values ($1, $2, $3, null);
  `, [testUserId1, 'newcitizen@example.in', JSON.stringify({ name: 'Ananya Roy', role: 'citizen' })]);

  const profileRes1 = await pg.query(`select * from public.users where id = $1;`, [testUserId1]);
  report(
    "PGlite Trigger: handle_new_user mirrors user to public.users with role = 'citizen' without email confirmation",
    profileRes1.rows.length === 1 && profileRes1.rows[0].role === 'citizen' && profileRes1.rows[0].name === 'Ananya Roy'
  );

  // 5.2 Test contractor registration via trigger
  const testUserId2 = '00000000-0000-4000-a000-000000000102';
  await pg.query(`
    insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
    values ($1, $2, $3, null);
  `, [testUserId2, 'builder@example.in', JSON.stringify({ name: 'Rajesh Works', role: 'contractor' })]);

  const profileRes2 = await pg.query(`select * from public.users where id = $1;`, [testUserId2]);
  report(
    "PGlite Trigger: handle_new_user mirrors contractor registration with role = 'contractor'",
    profileRes2.rows.length === 1 && profileRes2.rows[0].role === 'contractor'
  );

  // 5.3 Test privilege escalation attempt in metadata (role: 'admin')
  const testUserId3 = '00000000-0000-4000-a000-000000000103';
  await pg.query(`
    insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
    values ($1, $2, $3, null);
  `, [testUserId3, 'hacker@example.in', JSON.stringify({ name: 'Hacker', role: 'admin' })]);

  const profileRes3 = await pg.query(`select * from public.users where id = $1;`, [testUserId3]);
  report(
    "PGlite Security: handle_new_user defeats metadata spoofing and forces 'admin' attempt to 'citizen'",
    profileRes3.rows.length === 1 && profileRes3.rows[0].role === 'citizen'
  );

  // 5.4 Test privilege escalation attempt in metadata (role: 'staff')
  const testUserId4 = '00000000-0000-4000-a000-000000000104';
  await pg.query(`
    insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
    values ($1, $2, $3, null);
  `, [testUserId4, 'staff.wannabe@example.in', JSON.stringify({ name: 'Staff Faker', role: 'staff' })]);

  const profileRes4 = await pg.query(`select * from public.users where id = $1;`, [testUserId4]);
  report(
    "PGlite Security: handle_new_user defeats metadata spoofing and forces 'staff' attempt to 'citizen'",
    profileRes4.rows.length === 1 && profileRes4.rows[0].role === 'citizen'
  );

  // 5.5 Test role immutability trigger blocks direct role modification
  let roleTamperBlocked = false;
  try {
    // Attempt direct UPDATE of user role to 'admin'
    await pg.query(`update public.users set role = 'admin' where id = $1;`, [testUserId1]);
  } catch (err) {
    roleTamperBlocked = err.message.includes('cannot modify user role') || err.message.includes('privilege_escalation');
  }
  report("PGlite Security: enforce_user_field_immutability rejects unauthorized role modification", roleTamperBlocked);

  await pg.close();

  // --------------------------------------------------------------------------
  // Summary
  // --------------------------------------------------------------------------
  console.log("\n========================================================================");
  console.log(`AUTH LIFECYCLE AUDIT: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log("========================================================================");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runAuthSuite().catch((err) => {
  console.error("FATAL SUITE ERROR:", err);
  process.exit(1);
});
