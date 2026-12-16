#!/usr/bin/env node
/**
 * NagarSaathi — Initial Administrator Bootstrap Script
 *
 * Secure, idempotent provisioning script for bootstrapping the primary
 * administrative account using the Supabase Service Role Key.
 *
 * Usage:
 *   node scripts/bootstrap-admin.js [options]
 *
 * Options:
 *   --email <email>               Admin email (default: admin@nagarsaathi.gov.in)
 *   --name <name>                 Admin name (default: System Administrator)
 *   --password <password>         Optional explicit password (min 8 chars)
 *   --must-change-password        Force password change on first login
 *   --env-file <path>             Custom path to env file
 *   -h, --help                    Show this help message
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');

// 1. Help message
function printHelp() {
  console.log(`
NagarSaathi — Initial Administrator Bootstrap Script

Usage:
  node scripts/bootstrap-admin.js [options]

Options:
  --email <email>               Admin email (default: admin@nagarsaathi.gov.in)
  --name <name>                 Admin name (default: System Administrator)
  --password <password>         Optional explicit password (min 8 chars)
  --must-change-password        Force password change on first login
  --env-file <path>             Custom path to env file
  -h, --help                    Show this help message

Environment Variables:
  NEXT_PUBLIC_SUPABASE_URL      Supabase Project URL (required)
  SUPABASE_SERVICE_ROLE_KEY     Supabase Service Role Key (required)
  INITIAL_ADMIN_EMAIL           Default admin email
  INITIAL_ADMIN_NAME            Default admin name
  INITIAL_ADMIN_PASSWORD        Default admin password
  INITIAL_ADMIN_MUST_CHANGE_PASSWORD Force password change (true/false)
`);
}

// 2. Parse CLI arguments
const args = process.argv.slice(2);
let emailArg;
let nameArg;
let passwordArg;
let mustChangePasswordArg;
let envFileArg;

for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--help' || arg === '-h') {
    printHelp();
    process.exit(0);
  } else if (arg === '--email') {
    emailArg = args[++i];
  } else if (arg.startsWith('--email=')) {
    emailArg = arg.split('=')[1];
  } else if (arg === '--name') {
    nameArg = args[++i];
  } else if (arg.startsWith('--name=')) {
    nameArg = arg.split('=')[1];
  } else if (arg === '--password') {
    passwordArg = args[++i];
  } else if (arg.startsWith('--password=')) {
    passwordArg = arg.split('=')[1];
  } else if (arg === '--must-change-password') {
    mustChangePasswordArg = true;
  } else if (arg.startsWith('--must-change-password=')) {
    mustChangePasswordArg = arg.split('=')[1] === 'true';
  } else if (arg === '--env-file') {
    envFileArg = args[++i];
  } else if (arg.startsWith('--env-file=')) {
    envFileArg = arg.split('=')[1];
  } else {
    console.error(`[FATAL] Unknown argument: ${arg}`);
    console.error('Run "node scripts/bootstrap-admin.js --help" for usage information.');
    process.exit(1);
  }
}

// 3. Environment file loading
function loadEnvFile(filePath, isMandatory = false) {
  const resolved = path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(resolved)) {
    if (isMandatory) {
      console.error(`[FATAL] Specified env file does not exist: ${resolved}`);
      process.exit(1);
    }
    return;
  }

  // Use process.loadEnvFile if available (Node.js 20.6+)
  if (typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(resolved);
      return;
    } catch {
      // Fallback to manual line parsing on any error
    }
  }

  try {
    const content = fs.readFileSync(resolved, 'utf8');
    const lines = content.split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch (err) {
    if (isMandatory) {
      console.error(`[FATAL] Failed to read env file: ${err.message}`);
      process.exit(1);
    }
  }
}

if (envFileArg) {
  loadEnvFile(envFileArg, true);
} else {
  loadEnvFile('.env.local', false);
  loadEnvFile('.env', false);
}

// 4. Validate required configuration
const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

if (!supabaseUrl) {
  console.error('[FATAL] NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL) is required but not set.');
  process.exit(1);
}

try {
  const parsedUrl = new URL(supabaseUrl);
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw new Error('Protocol must be http or https');
  }
} catch (urlErr) {
  console.error(`[FATAL] Invalid Supabase URL: "${supabaseUrl}".`);
  process.exit(1);
}

if (!serviceRoleKey) {
  console.error('[FATAL] SUPABASE_SERVICE_ROLE_KEY is required but not set.');
  process.exit(1);
}

// 5. Configuration parameters & input validation
const email = (emailArg || process.env.INITIAL_ADMIN_EMAIL || 'admin@nagarsaathi.gov.in').trim();
const name = (nameArg || process.env.INITIAL_ADMIN_NAME || 'System Administrator').trim();
const providedPassword = passwordArg !== undefined ? passwordArg : process.env.INITIAL_ADMIN_PASSWORD;
const mustChangePassword = mustChangePasswordArg !== undefined 
  ? mustChangePasswordArg 
  : (process.env.INITIAL_ADMIN_MUST_CHANGE_PASSWORD === 'true');

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
if (!emailRegex.test(email)) {
  console.error(`[FATAL] Invalid email address: "${email}".`);
  process.exit(1);
}

if (name.length < 2 || name.length > 120) {
  console.error('[FATAL] Admin name must be between 2 and 120 characters.');
  process.exit(1);
}

if (providedPassword !== undefined && providedPassword.length < 8) {
  console.error('[FATAL] Admin password must be at least 8 characters long.');
  process.exit(1);
}

// 6. CSPRNG Password Generator
function generateSecurePassword(length = 20) {
  const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const LOWER = 'abcdefghjkmnpqrstuvwxyz';
  const DIGITS = '23456789';
  const SYMBOLS = '!@#$%^&*()_+-=';
  const ALL = UPPER + LOWER + DIGITS + SYMBOLS;

  // Guarantee at least one character from each set
  const passwordChars = [
    UPPER[crypto.randomInt(0, UPPER.length)],
    LOWER[crypto.randomInt(0, LOWER.length)],
    DIGITS[crypto.randomInt(0, DIGITS.length)],
    SYMBOLS[crypto.randomInt(0, SYMBOLS.length)],
  ];

  for (let i = passwordChars.length; i < length; i++) {
    passwordChars.push(ALL[crypto.randomInt(0, ALL.length)]);
  }

  // Fisher-Yates shuffle with crypto.randomInt
  for (let i = passwordChars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const temp = passwordChars[i];
    passwordChars[i] = passwordChars[j];
    passwordChars[j] = temp;
  }

  return passwordChars.join('');
}

// 7. Main execution
async function main() {
  console.log('========================================================================');
  console.log('NAGARSAATHI: INITIAL ADMINISTRATOR BOOTSTRAP');
  console.log('========================================================================');
  console.log(`Target Email:         ${email}`);
  console.log(`Target Name:          ${name}`);
  console.log(`Must Change Password: ${mustChangePassword}`);

  const isGenerated = !providedPassword;
  const finalPassword = providedPassword || generateSecurePassword(20);

  if (isGenerated) {
    console.log('Password Mode:        Auto-generated CSPRNG (20 characters)');
  } else {
    console.log('Password Mode:        Explicitly provided (secret redacted)');
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });

  // Check if admin already exists in public.users
  const { data: existingUser, error: checkError } = await supabase
    .from('users')
    .select('id, email, role, status, must_change_password')
    .eq('email', email)
    .maybeSingle();

  if (checkError) {
    console.error(`[FATAL] Error querying public.users: ${checkError.message}`);
    process.exit(1);
  }

  // Idempotency: Active admin already exists
  if (existingUser && existingUser.role === 'admin' && existingUser.status === 'active') {
    console.log(`\n[INFO] Administrator account (${email}) already exists and is active. No changes made.`);
    process.exit(0);
  }

  // Existing user with lower role or inactive status: Promote to active admin
  if (existingUser) {
    console.log(`\n[INFO] User (${email}) found with role '${existingUser.role}' and status '${existingUser.status}'.`);
    console.log('[INFO] Promoting user to active administrator...');

    const { error: updateError } = await supabase
      .from('users')
      .update({
        role: 'admin',
        status: 'active',
        must_change_password: mustChangePassword,
        updated_at: new Date().toISOString()
      })
      .eq('id', existingUser.id);

    if (updateError) {
      console.error(`[FATAL] Failed to promote user in public.users: ${updateError.message}`);
      process.exit(1);
    }

    // Synchronize Auth metadata
    const { error: authUpdateError } = await supabase.auth.admin.updateUserById(existingUser.id, {
      user_metadata: { name, role: 'admin' },
      app_metadata: { role: 'admin', status: 'active', must_change_password: mustChangePassword }
    });

    if (authUpdateError) {
      console.warn(`[WARN] Auth user metadata update warning: ${authUpdateError.message}`);
    }

    // Defensive audit logging
    try {
      await supabase.from('account_management_audit').insert({
        actor_id: existingUser.id,
        target_user_id: existingUser.id,
        action: 'admin_provisioned',
        metadata: { method: 'bootstrap_script', email, promoted: true }
      });
    } catch {
      console.warn('[WARN] Audit log record could not be written (table may not exist yet).');
    }

    console.log(`[SUCCESS] User (${email}) promoted to active administrator successfully.`);
    process.exit(0);
  }

  // User does not exist in public.users: Create via Admin API
  let userId;
  const { data: createData, error: createError } = await supabase.auth.admin.createUser({
    email,
    password: finalPassword,
    email_confirm: true,
    user_metadata: { name, role: 'admin' },
    app_metadata: { role: 'admin', status: 'active', must_change_password: mustChangePassword }
  });

  if (createError) {
    // Check for orphaned GoTrue auth record
    if (createError.message && /already registered|already exists/i.test(createError.message)) {
      console.log(`[INFO] Auth record already exists for ${email}. Reconciling orphaned auth user...`);
      const { data: listData, error: listError } = await supabase.auth.admin.listUsers();
      if (listError) {
        console.error(`[FATAL] Failed to list auth users for reconciliation: ${listError.message}`);
        process.exit(1);
      }
      const authUser = (listData.users || []).find(u => u.email && u.email.toLowerCase() === email.toLowerCase());
      if (!authUser) {
        console.error(`[FATAL] Auth user reported existing but could not be resolved by email (${email}).`);
        process.exit(1);
      }
      userId = authUser.id;

      // Update password & metadata for orphaned auth user
      const { error: syncAuthError } = await supabase.auth.admin.updateUserById(userId, {
        password: finalPassword,
        user_metadata: { name, role: 'admin' },
        app_metadata: { role: 'admin', status: 'active', must_change_password: mustChangePassword }
      });
      if (syncAuthError) {
        console.warn(`[WARN] Warning updating orphaned auth record: ${syncAuthError.message}`);
      }
    } else {
      console.error(`[FATAL] Failed to create administrator via Supabase Admin API: ${createError.message}`);
      process.exit(1);
    }
  } else {
    userId = createData.user.id;
  }

  // Ensure public.users row is synchronized with role='admin' and status='active'
  const { error: upsertError } = await supabase
    .from('users')
    .upsert({
      id: userId,
      email,
      name,
      role: 'admin',
      status: 'active',
      must_change_password: mustChangePassword,
      confirmed_at: new Date().toISOString()
    }, { onConflict: 'id' });

  if (upsertError) {
    console.error(`[FATAL] Failed to upsert public.users record: ${upsertError.message}`);
    process.exit(1);
  }

  // Defensive audit log insertion
  try {
    await supabase.from('account_management_audit').insert({
      actor_id: userId,
      target_user_id: userId,
      action: 'admin_provisioned',
      metadata: { method: 'bootstrap_script', email, initial: true }
    });
  } catch {
    console.warn('[WARN] Audit log record could not be written (table may not exist yet).');
  }

  console.log('\n========================================================================');
  console.log('✓ INITIAL ADMINISTRATOR CREATED SUCCESSFULLY');
  console.log('========================================================================');
  console.log(`User ID:              ${userId}`);
  console.log(`Email:                ${email}`);
  console.log(`Name:                 ${name}`);
  console.log(`Role:                 admin`);
  console.log(`Status:               active`);
  console.log(`Must Change Password: ${mustChangePassword}`);

  if (isGenerated) {
    console.log('------------------------------------------------------------------------');
    console.log('TEMPORARY PASSWORD (DISPLAYED ONCE):');
    console.log(`\n  ${finalPassword}\n`);
    console.log('Store this password securely. It will NOT be displayed again.');
    console.log('------------------------------------------------------------------------');
  } else {
    console.log('------------------------------------------------------------------------');
    console.log('Password:             [Provided via environment / CLI — secret redacted]');
    console.log('------------------------------------------------------------------------');
  }
  console.log('========================================================================\n');
  process.exit(0);
}

main().catch(err => {
  console.error(`[FATAL] Unexpected error: ${err.message}`);
  process.exit(1);
});
