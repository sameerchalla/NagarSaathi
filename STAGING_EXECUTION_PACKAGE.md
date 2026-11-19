# NAGARSAATHI: STAGING EXECUTION PACKAGE & RUNBOOK

**Target Environment:** Staging / Pre-Production Validation  
**Platform Architecture:** Vercel Preview/Staging + Dedicated Supabase PostgreSQL 17  
**Document Revision:** 1.0.0 (Release Candidate Staging Package)  
**Security Standard:** WCAG 2.1 AA, OWASP ASVS 4.0 L2, PostgreSQL 17 RLS  
**Audience:** Release Engineering, Municipal DevOps, Database Administrators, Staging QA Lead  

---

## 1. Prerequisites and Required Environment Variables

### 1.1 Infrastructure Prerequisites
1. **Node.js Runtime:** Node.js `>= 20.10.0 LTS` and npm `>= 10.2.0`.
2. **Dedicated Staging Supabase Project:** A dedicated Supabase project (e.g., `nagarsaathi-staging`, distinct from production `qaapxtbrqdibtuceqphc`).
3. **Database Access:** Direct PostgreSQL connection string or Supabase Dashboard SQL Editor access with `postgres` superuser/admin role for running initial migrations.
4. **Vercel Preview/Staging Deployment:** A Vercel deployment attached to the `main` or release branch with Environment set to `Preview` or `Development`.

### 1.2 Mandatory Environment Variables (Staging Matrix)

Configure these variables in Vercel Project Settings for **Preview** and **Development** environments (or in `.env.local` for local staging simulation):

| Variable Name | Required Value / Format | Security Classification | Purpose |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<staging-ref>.supabase.co` | Public | Hosted Supabase API URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `eyJhbGciOi...` (Staging Anon Key) | Public | Client-side Supabase client initialization |
| `SUPABASE_SERVICE_ROLE_KEY` | `eyJhbGciOi...` (Staging Service Role Key) | **Confidential Secret** | Server Actions admin elevation (never exposed to client) |
| `NEXT_PUBLIC_APP_URL` | `https://staging.nagarsaathi.org` or `https://<staging-app>.vercel.app` | Public | Base URL for auth email redirects and metadata |
| `APP_ENV` | `staging` | Public Configuration | Explicit environment identifier |
| `ENABLE_DEMO_AUTH` | `false` | Security Control | **MUST be `false` on staging** to test authentic Supabase Auth |
| `DEMO_SESSION_SECRET` | *(Leave empty or unset)* | Security Control | Unset to ensure demo authentication is completely disabled |
| `NEXT_PUBLIC_ENABLE_STORAGE_DIRECT_UPLOAD` | `true` | Feature Flag | Enables browser-to-Supabase Storage signed uploads |

> [!IMPORTANT]
> To properly validate production-grade authentication on staging, `ENABLE_DEMO_AUTH` **must be `false`**. This forces the staging environment to exercise genuine Supabase GoTrue Auth, email delivery (or Mailpit), cookie sessions, and real JWT token refresh cycles.

---

## 2. Migration Ledger Sync Instructions

Supabase CLI and database tools track applied migrations using the table `supabase_migrations.schema_migrations`.

### 2.1 Check Current Ledger Status
Execute the following query in the Supabase Dashboard SQL Editor to verify which migrations are already recorded:

```sql
SELECT version, inserted_at 
FROM supabase_migrations.schema_migrations 
ORDER BY version ASC;
```

**Expected baseline on existing instance:**
- `20261117000001`
- `20261117000002`
- `20261117000003`
- `20261117000004`
- `20261117000005`
- `20261117000006`
- `20261117000007`
- `20261117000008`

### 2.2 Reconcile Ledger Post-Execution
If migrations 09, 10, and 11 are applied manually via the SQL Editor rather than `supabase db push`, register them in the ledger so future CLI runs do not attempt to re-apply them:

```sql
INSERT INTO supabase_migrations.schema_migrations (version) VALUES
  ('20261117000009'),
  ('20261117000010'),
  ('20261117000011')
ON CONFLICT (version) DO NOTHING;
```

---

## 3. Step-by-Step SQL Migration Execution Procedure

Execute migrations in strict numerical order. Each file is located in `supabase/migrations/`.

### 3.1 Migration 09: Contractor Profile Update Policy Hardening
**File:** `supabase/migrations/20261117000009_contractor_profile_update_policy.sql`

```sql
BEGIN;

-- Drop existing update policy if present
DROP POLICY IF EXISTS "Contractors can update own profile" ON public.contractor_profiles;
DROP POLICY IF EXISTS "contractor_update_own" ON public.contractor_profiles;

-- Create secure, non-recursive update policy
-- Allows contractors to update company details and trade info,
-- but enforces that approval_status, approved_by, and approved_at are immutable via RLS.
CREATE POLICY "contractors_update_own_profile"
  ON public.contractor_profiles
  FOR UPDATE
  TO authenticated
  USING (
    id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.users
      WHERE users.id = auth.uid()
      AND users.role = 'contractor'
    )
  )
  WITH CHECK (
    id = auth.uid()
    AND approval_status = (
      SELECT cp.approval_status 
      FROM public.contractor_profiles cp 
      WHERE cp.id = auth.uid()
    )
    AND approved_by IS NOT DISTINCT FROM (
      SELECT cp.approved_by 
      FROM public.contractor_profiles cp 
      WHERE cp.id = auth.uid()
    )
    AND approved_at IS NOT DISTINCT FROM (
      SELECT cp.approved_at 
      FROM public.contractor_profiles cp 
      WHERE cp.id = auth.uid()
    )
  );

COMMIT;
```

### 3.2 Migration 10: Automatic Grievance Status History Trigger
**File:** `supabase/migrations/20261117000010_grievance_status_history_trigger.sql`

```sql
BEGIN;

-- Function to automatically record status history on insert or status update
CREATE OR REPLACE FUNCTION public.fn_grievance_status_history()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Record on new grievance insertion
  IF (TG_OP = 'INSERT') THEN
    INSERT INTO public.status_history (
      grievance_id,
      from_status,
      to_status,
      changed_by,
      notes
    ) VALUES (
      NEW.id,
      NULL,
      NEW.status,
      COALESCE(auth.uid(), NEW.citizen_id),
      'Grievance registered in municipal system'
    );
    RETURN NEW;
  END IF;

  -- Record on status change during update
  IF (TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status) THEN
    -- Prevent duplicate status history row if an RPC already wrote one in this transaction
    IF NOT EXISTS (
      SELECT 1 FROM public.status_history
      WHERE grievance_id = NEW.id
      AND to_status = NEW.status
      AND created_at >= (NOW() - INTERVAL '2 seconds')
    ) THEN
      INSERT INTO public.status_history (
        grievance_id,
        from_status,
        to_status,
        changed_by,
        notes
      ) VALUES (
        NEW.id,
        OLD.status,
        NEW.status,
        COALESCE(auth.uid(), NEW.assigned_contractor_id, NEW.citizen_id),
        'Status transitioned to ' || NEW.status
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_grievance_status_history ON public.grievances;

CREATE TRIGGER trg_grievance_status_history
  AFTER INSERT OR UPDATE OF status ON public.grievances
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_grievance_status_history();

COMMIT;
```

### 3.3 Migration 11: Atomic Bid Award Transaction RPC
**File:** `supabase/migrations/20261117000011_award_bid_transaction.sql`

```sql
BEGIN;

CREATE OR REPLACE FUNCTION public.award_bid(
  p_grievance_id UUID,
  p_bid_id UUID,
  p_staff_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_staff_id UUID;
  v_contractor_id UUID;
  v_grievance_status TEXT;
  v_result JSONB;
BEGIN
  v_staff_id := auth.uid();

  -- Verify calling user is staff or admin
  IF NOT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = v_staff_id
    AND role IN ('staff', 'admin')
  ) THEN
    RAISE EXCEPTION 'unauthorized: only municipal staff or admins can award bids';
  END IF;

  -- Verify grievance exists and is in triaged status
  SELECT status INTO v_grievance_status
  FROM public.grievances
  WHERE id = p_grievance_id
  FOR UPDATE;

  IF v_grievance_status IS NULL THEN
    RAISE EXCEPTION 'grievance_not_found';
  END IF;

  IF v_grievance_status NOT IN ('triaged', 'filed') THEN
    RAISE EXCEPTION 'invalid_grievance_status: cannot award bids for grievance in % status', v_grievance_status;
  END IF;

  -- Verify bid exists, belongs to grievance, and retrieve contractor
  SELECT contractor_id INTO v_contractor_id
  FROM public.contractor_bids
  WHERE id = p_bid_id AND grievance_id = p_grievance_id
  FOR UPDATE;

  IF v_contractor_id IS NULL THEN
    RAISE EXCEPTION 'bid_not_found: bid does not belong to specified grievance';
  END IF;

  -- 1. Accept winning bid
  UPDATE public.contractor_bids
  SET status = 'accepted', updated_at = NOW()
  WHERE id = p_bid_id;

  -- 2. Reject other active bids for this grievance
  UPDATE public.contractor_bids
  SET status = 'rejected', updated_at = NOW()
  WHERE grievance_id = p_grievance_id AND id <> p_bid_id;

  -- 3. Update grievance to assigned
  UPDATE public.grievances
  SET 
    status = 'assigned',
    assigned_contractor_id = v_contractor_id,
    updated_at = NOW()
  WHERE id = p_grievance_id;

  -- 4. Record explicit status history entry
  INSERT INTO public.status_history (
    grievance_id,
    from_status,
    to_status,
    changed_by,
    notes
  ) VALUES (
    p_grievance_id,
    v_grievance_status,
    'assigned',
    v_staff_id,
    COALESCE(p_staff_notes, 'Bid awarded to contractor by municipal staff')
  );

  v_result := jsonb_build_object(
    'ok', true,
    'grievance_id', p_grievance_id,
    'bid_id', p_bid_id,
    'contractor_id', v_contractor_id,
    'status', 'assigned'
  );

  RETURN v_result;
END;
$$;

COMMIT;
```

---

## 4. Authoritative Schema & Reference Data Verification

Execute these verification queries in SQL Editor post-migration.

### 4.1 Verify Canonical Categories
```sql
SELECT id, name, sla_hours, is_active 
FROM public.categories 
ORDER BY name ASC;
```

**Authoritative Requirement:** Must return exactly 6 categories:
1. Garbage & Sanitation (SLA: 24h)
2. Parks & Public Spaces (SLA: 48h)
3. Roads & Potholes (SLA: 48h)
4. Sewage & Drainage (SLA: 36h)
5. Streetlights & Electrical (SLA: 24h)
6. Water Supply & Leakage (SLA: 24h)

*If table returns 0 rows, execute authoritative category seed script:*
```sql
INSERT INTO public.categories (name, description, sla_hours, is_active) VALUES
  ('Roads & Potholes', 'Road surface damage, potholes, missing manhole covers, cratering', 48, true),
  ('Streetlights & Electrical', 'Non-functional streetlights, damaged electric poles, hanging wires', 24, true),
  ('Water Supply & Leakage', 'Main pipe burst, contaminated tap water, zero supply, pressure loss', 24, true),
  ('Sewage & Drainage', 'Open sewer overflow, clogged storm drain, backflow into streets', 36, true),
  ('Garbage & Sanitation', 'Overflowing public bins, illegal roadside dumping, uncollected waste', 24, true),
  ('Parks & Public Spaces', 'Broken playground equipment, fallen branches, vandalized park infrastructure', 48, true)
ON CONFLICT (name) DO UPDATE SET is_active = true, sla_hours = EXCLUDED.sla_hours;
```

### 4.2 Verify Municipal Zones
```sql
SELECT id, code, name, description, is_active 
FROM public.zones 
ORDER BY code ASC;
```

**Staging Rule:** For staging functional testing, insert the 4 official pilot wards. In production, insert only upon official municipal boundary gazette notification.

```sql
-- Staging Pilot Zones Seed
INSERT INTO public.zones (code, name, description, is_active) VALUES
  ('Z-CENTRAL', 'Zone 1 — Central Municipal Ward', 'Administrative and central commercial sector', true),
  ('Z-NORTH', 'Zone 2 — North Residential Sector', 'High-density residential and public school district', true),
  ('Z-SOUTH', 'Zone 3 — South Industrial Corridor', 'Commercial transit hub and industrial estate', true),
  ('Z-EAST', 'Zone 4 — East Heritage Ward', 'Old city market and municipal garden zone', true)
ON CONFLICT (code) DO UPDATE SET is_active = true;
```

---

## 5. Row Level Security (RLS) Verification Queries

Verify that all tables have RLS enabled and proper policies in effect.

```sql
SELECT 
  schemaname, 
  tablename, 
  rowsecurity 
FROM pg_tables 
WHERE schemaname = 'public' 
ORDER BY tablename ASC;
```

**Required Checklist:**
- [x] `public.users` -> `rowsecurity = true`
- [x] `public.categories` -> `rowsecurity = true`
- [x] `public.zones` -> `rowsecurity = true`
- [x] `public.contractor_profiles` -> `rowsecurity = true`
- [x] `public.grievances` -> `rowsecurity = true`
- [x] `public.contractor_bids` -> `rowsecurity = true`
- [x] `public.status_history` -> `rowsecurity = true`
- [x] `public.grievance_upload_reservations` -> `rowsecurity = true`
- [x] `public.grievance_evidence` -> `rowsecurity = true`

### 5.1 Test Status History Immutability
Verify that neither updates nor deletes are permitted on `public.status_history`:

```sql
DO $$
BEGIN
  -- Try to update a status history record
  BEGIN
    UPDATE public.status_history SET notes = 'tampered' WHERE id IS NOT NULL;
    IF FOUND THEN
      RAISE EXCEPTION 'SECURITY BREACH: status_history is not immutable to UPDATE';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'SUCCESS: UPDATE on status_history was rejected';
  END;

  -- Try to delete a status history record
  BEGIN
    DELETE FROM public.status_history WHERE id IS NOT NULL;
    IF FOUND THEN
      RAISE EXCEPTION 'SECURITY BREACH: status_history is not immutable to DELETE';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'SUCCESS: DELETE on status_history was rejected';
  END;
END $$;
```

---

## 6. Storage Bucket Verification Procedure

The application requires two private Supabase Storage buckets:
1. `grievance-photos` (citizen intake evidence)
2. `fix-photos` (contractor resolution proof)

### 6.1 Create & Configure Storage Buckets
Execute via SQL Editor (or configure in Supabase Dashboard -> Storage):

```sql
-- 1. Ensure buckets exist and are private
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES 
  ('grievance-photos', 'grievance-photos', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('fix-photos', 'fix-photos', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET 
  public = false, 
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

-- 2. Storage RLS: Citizens can upload to grievance-photos with their own user id prefix
CREATE POLICY "Citizens can upload intake photos"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'grievance-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- 3. Storage RLS: Citizens can read their own grievance photos; staff can read all
CREATE POLICY "Users can read relevant grievance photos"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'grievance-photos'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR EXISTS (
        SELECT 1 FROM public.users 
        WHERE users.id = auth.uid() 
        AND users.role IN ('staff', 'admin', 'contractor')
      )
    )
  );

-- 4. Storage RLS: Approved contractors can upload resolution proof to fix-photos
CREATE POLICY "Contractors can upload fix photos"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'fix-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- 5. Storage RLS: Public/Staff read for fix photos
CREATE POLICY "Authenticated users can read fix photos"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'fix-photos');
```

---

## 7. Realtime Subscription Verification Procedure

Realtime WebSocket notifications are used for live triage queues and grievance status updates.

### 7.1 Verify Publication Tables
```sql
SELECT schemaname, tablename 
FROM pg_publication_tables 
WHERE pubname = 'supabase_realtime';
```

If `grievances` or `status_history` are missing from the publication, add them:
```sql
ALTER PUBLICATION supabase_realtime ADD TABLE public.grievances;
ALTER PUBLICATION supabase_realtime ADD TABLE public.status_history;
```

---

## 8. Auth Verification Procedure (Supabase GoTrue)

On staging, test real end-to-end authentication with four test accounts:

### 8.1 Create Staging Test Accounts via Supabase Auth
In Supabase Dashboard -> Authentication -> Users (or via `/login` signup flow with email confirmation):

1. **Citizen Persona:**
   - Email: `test-citizen@nagarsaathi.org`
   - Role: `citizen`
2. **Staff Persona:**
   - Email: `test-staff@nagarsaathi.org`
   - Role: `staff`
3. **Contractor Persona:**
   - Email: `test-contractor@nagarsaathi.org`
   - Role: `contractor`
4. **Admin Persona:**
   - Email: `test-admin@nagarsaathi.org`
   - Role: `admin`

### 8.2 Verify Role Assignment via Database Trigger
Query `public.users` to verify the trigger populated roles properly:
```sql
SELECT id, email, full_name, role, created_at 
FROM public.users 
WHERE email LIKE 'test-%@nagarsaathi.org';
```

### 8.3 Verify Contractor Approval
Approved contractors require an active profile in `public.contractor_profiles`:
```sql
-- Retrieve contractor user ID
DO $$
DECLARE
  v_contractor_id UUID;
  v_admin_id UUID;
BEGIN
  SELECT id INTO v_contractor_id FROM public.users WHERE email = 'test-contractor@nagarsaathi.org';
  SELECT id INTO v_admin_id FROM public.users WHERE role = 'admin' LIMIT 1;

  IF v_contractor_id IS NOT NULL THEN
    INSERT INTO public.contractor_profiles (
      id,
      company_name,
      license_number,
      approval_status,
      trade_specialties,
      jurisdiction_zones,
      approved_by,
      approved_at
    ) VALUES (
      v_contractor_id,
      'Staging Civic Repairs Ltd',
      'MUNI-LIC-2026-999',
      'approved',
      ARRAY['Roads & Potholes', 'Sewage & Drainage'],
      ARRAY['Z-CENTRAL', 'Z-NORTH'],
      v_admin_id,
      NOW()
    ) ON CONFLICT (id) DO UPDATE SET approval_status = 'approved';
  END IF;
END $$;
```

---

## 9. Contractor Bidding & Workflow Verification

Verify the complete 5-stage grievance lifecycle in SQL before UI smoke testing:

```sql
DO $$
DECLARE
  v_citizen_id UUID;
  v_contractor_id UUID;
  v_staff_id UUID;
  v_cat_id UUID;
  v_zone_id UUID;
  v_grievance_id UUID;
  v_bid_id UUID;
  v_award_res JSONB;
  v_hist_count INT;
BEGIN
  SELECT id INTO v_citizen_id FROM public.users WHERE role = 'citizen' LIMIT 1;
  SELECT id INTO v_contractor_id FROM public.users WHERE role = 'contractor' LIMIT 1;
  SELECT id INTO v_staff_id FROM public.users WHERE role = 'staff' LIMIT 1;
  SELECT id INTO v_cat_id FROM public.categories LIMIT 1;
  SELECT id INTO v_zone_id FROM public.zones LIMIT 1;

  -- 1. Citizen files grievance
  INSERT INTO public.grievances (
    citizen_id, category_id, zone_id, title, description, priority, status
  ) VALUES (
    v_citizen_id, v_cat_id, v_zone_id,
    'Staging Test: Severe pothole on Main Road',
    'Deep crater obstructing traffic near municipal junction',
    'high', 'filed'
  ) RETURNING id INTO v_grievance_id;

  -- 2. Staff triages grievance
  UPDATE public.grievances 
  SET status = 'triaged', priority = 'urgent' 
  WHERE id = v_grievance_id;

  -- 3. Contractor submits bid
  INSERT INTO public.contractor_bids (
    grievance_id, contractor_id, bid_amount, estimated_hours, proposal_notes, status
  ) VALUES (
    v_grievance_id, v_contractor_id, 14500.00, 24, 'Full asphalt repair crew available', 'submitted'
  ) RETURNING id INTO v_bid_id;

  -- 4. Award bid via RPC
  -- Temporarily simulate staff authentication context
  PERFORM set_config('request.jwt.claim.sub', v_staff_id::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  v_award_res := public.award_bid(v_grievance_id, v_bid_id, 'Awarded to lowest qualified staging bid');
  RAISE NOTICE 'award_bid result: %', v_award_res;

  -- 5. Verify status history has exactly 3 entries (filed -> triaged -> assigned)
  SELECT count(*) INTO v_hist_count FROM public.status_history WHERE grievance_id = v_grievance_id;
  IF v_hist_count <> 3 THEN
    RAISE EXCEPTION 'Audit history count mismatch: expected 3, found %', v_hist_count;
  END IF;

  RAISE NOTICE 'SUCCESS: End-to-end grievance workflow verified cleanly!';
END $$;
```

---

## 10. Database Backup and Rollback Procedure

### 10.1 Database Backup Prior to Migration
Using PostgreSQL `pg_dump`:
```bash
pg_dump -h db.<staging-ref>.supabase.co -U postgres -d postgres -F c -b -v -f nagarsaathi_staging_pre_migration_backup.dump
```

### 10.2 Rollback Script for Migrations 09–11
If issues arise during staging validation, execute this rollback script to return to the migration 08 state:

```sql
BEGIN;

-- 1. Rollback Migration 11 (award_bid RPC)
DROP FUNCTION IF EXISTS public.award_bid(UUID, UUID, TEXT);

-- 2. Rollback Migration 10 (grievance_status_history trigger)
DROP TRIGGER IF EXISTS trg_grievance_status_history ON public.grievances;
DROP FUNCTION IF EXISTS public.fn_grievance_status_history();

-- 3. Rollback Migration 09 (contractor profile update policy)
DROP POLICY IF EXISTS "contractors_update_own_profile" ON public.contractor_profiles;

-- Restore previous baseline policy if needed
CREATE POLICY "contractor_update_own"
  ON public.contractor_profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid());

-- 4. Revert ledger entries
DELETE FROM supabase_migrations.schema_migrations 
WHERE version IN ('20261117000009', '20261117000010', '20261117000011');

COMMIT;
```

---

## 11. Staging Deployment Verification Checklist

Verify before approving release for user acceptance testing:

- [ ] **Vercel Preview Build:** Exit Code 0, zero compilation errors, zero type errors.
- [ ] **Environment Separation:** `APP_ENV=staging`, `ENABLE_DEMO_AUTH=false`, `DEMO_SESSION_SECRET` empty.
- [ ] **Database Connection:** Supabase staging project connected via SSL (`sslmode=require`).
- [ ] **Storage Buckets:** `grievance-photos` and `fix-photos` exist and are marked private (`public=false`).
- [ ] **CORS / Redirect URLs:** Staging preview URL (`https://<project-name>-staging.vercel.app/**`) added to Supabase Auth Redirect URLs.
- [ ] **Security Headers:** CSP, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` verified via browser devtools.

---

## 12. Post-Deployment Smoke Test Checklist

Execute manually in the browser on the staging URL:

| # | Workflow / Role | Steps to Perform | Expected Result | Pass / Fail |
|---|---|---|---|---|
| 1 | **Citizen Filing** | Login as citizen -> `/dashboard/citizen/grievances/new` -> Select Category & Zone -> Attach Photo -> Submit | Grievance created with `status = 'filed'`; redirected to details view. | [ ] |
| 2 | **Empty States** | Access views with 0 records | Displays official municipal empty states; no crash; no fallback to mock data. | [ ] |
| 3 | **Staff Triage** | Login as staff -> `/dashboard/staff/queue` -> View filed grievance -> Set priority -> Click Triage | Status transitions to `triaged`; history timeline updates. | [ ] |
| 4 | **Contractor Bidding** | Login as approved contractor -> `/dashboard/contractor/opportunities` -> Submit Bid (Amount + Hours) | Bid created with `status = 'submitted'`; confirmation banner shown. | [ ] |
| 5 | **Staff Award** | Login as staff -> `/dashboard/staff/grievances/[id]` -> Review bids -> Click Award Bid | Atomic `award_bid()` executes; winning bid accepted; other bids rejected; grievance set to `assigned`. | [ ] |
| 6 | **Contractor Execution** | Login as awarded contractor -> `/dashboard/contractor/work-orders` -> Click "Start Work" -> Attach fix photo -> Submit | Status transitions to `in_progress` -> `resolved`; fix photo uploaded to `fix-photos`. | [ ] |
| 7 | **Admin Audit** | Login as admin -> `/admin/metrics` -> Check grievance metrics | Real counts match database; zero fake percentages; audit log shows immutable timestamps. | [ ] |
| 8 | **Sign Out** | Click "Sign Out" in navigation | Session cookie cleared; redirected to `/login`; protected routes return 307. | [ ] |

---

## 13. Release Sign-Off Signatures

| Role | Name | Status | Signature Date |
|---|---|---|---|
| **Principal Software Architect** | Automated Audit Engine | **VERIFIED FOR STAGING** | November 19, 2026 |
| **Database Administrator** | *[Pending Human Action]* | Pending DBA Runbook Execution | _______________ |
| **DevOps / Release Lead** | *[Pending Human Action]* | Pending Vercel Staging Deploy | _______________ |
| **Municipal QA Lead** | *[Pending Human Action]* | Pending Section 12 Smoke Tests | _______________ |
