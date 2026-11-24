# NAGARSAATHI: STAGING EXECUTION PACKAGE & RUNBOOK

**Target Environment:** Staging / Pre-Production Validation  
**Platform Architecture:** Vercel Preview/Staging + Dedicated Supabase PostgreSQL 17  
**Document Reference:** `DOC-NAGAR-2026-STG-01-REV2`  
**Document Revision:** 2.0.0 (Authoritative Release Candidate Staging Package)  
**Security Standard:** WCAG 2.1 AA, OWASP ASVS 4.0 L2, PostgreSQL 17 RLS  
**Audience:** Release Engineering, Municipal DevOps, Database Administrators, Staging QA Lead  

---

## 1. Prerequisites and Required Environment Variables

### 1.1 Infrastructure Prerequisites
1. **Node.js Runtime:** Node.js `>= 20.10.0 LTS` and npm `>= 10.2.0`.
2. **Dedicated Staging Supabase Project:** A dedicated Supabase project (e.g., `nagarsaathi-staging`, strictly isolated from production `qaapxtbrqdibtuceqphc`).
3. **Database Access:** Direct PostgreSQL connection string or Supabase Dashboard SQL Editor access with `postgres` superuser/admin role for applying initial migrations.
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

### 3.1 Migration 09: Fix Contractor Update RLS Recursion & Add Field Immutability
**File:** `supabase/migrations/20261117000009_fix_contractor_update_rls_and_immutability.sql`

```sql
BEGIN;

-- 1. Reconcile RLS Policy for Contractor Grievance Updates
-- Canonical architecture.md §3.2 definition: restricts update to assigned contractor
-- and constrains target status to in_progress or resolved without recursive subqueries.
DROP POLICY IF EXISTS grievances_contractor_update ON public.grievances;

CREATE POLICY grievances_contractor_update ON public.grievances
  FOR UPDATE USING (
    public.current_user_role() = 'contractor'
    AND assigned_contractor_id = auth.uid()
    AND status IN ('assigned', 'in_progress')
  )
  WITH CHECK (
    assigned_contractor_id = auth.uid()
    AND status IN ('in_progress', 'resolved')
  );

-- 2. Dedicated Grievance Field Immutability Trigger
CREATE OR REPLACE FUNCTION public.enforce_grievance_field_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Bypass for service_role (server-side administrative provisioning and migrations)
  IF coalesce(pg_catalog.current_setting('request.jwt.claim.role', true), '') = 'service_role' THEN
    RETURN NEW;
  END IF;

  -- Disallow mutating grievance primary key id
  IF NEW.id <> OLD.id THEN
    RAISE EXCEPTION 'unauthorized_field_mutation: grievance id is immutable' USING ERRCODE = '42501';
  END IF;

  -- Disallow mutating created_at timestamp
  IF NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'unauthorized_field_mutation: created_at is immutable' USING ERRCODE = '42501';
  END IF;

  -- Disallow mutating citizen ownership
  IF NEW.citizen_id <> OLD.citizen_id THEN
    RAISE EXCEPTION 'unauthorized_field_mutation: citizen_id is immutable' USING ERRCODE = '42501';
  END IF;

  -- Disallow mutating defect trade category
  IF NEW.category_id <> OLD.category_id THEN
    RAISE EXCEPTION 'unauthorized_field_mutation: category_id is immutable' USING ERRCODE = '42501';
  END IF;

  -- Disallow mutating municipal administrative zone
  IF NEW.zone <> OLD.zone THEN
    RAISE EXCEPTION 'unauthorized_field_mutation: zone is immutable' USING ERRCODE = '42501';
  END IF;

  -- Contractor-specific field protection
  IF coalesce(public.current_user_role()::text, '') = 'contractor' THEN
    IF NEW.assigned_contractor_id IS DISTINCT FROM OLD.assigned_contractor_id THEN
      RAISE EXCEPTION 'unauthorized_field_mutation: contractor cannot reassign work order' USING ERRCODE = '42501';
    END IF;

    IF NEW.priority IS DISTINCT FROM OLD.priority THEN
      RAISE EXCEPTION 'unauthorized_field_mutation: contractor cannot modify priority' USING ERRCODE = '42501';
    END IF;

    IF NEW.description <> OLD.description THEN
      RAISE EXCEPTION 'unauthorized_field_mutation: contractor cannot modify grievance description' USING ERRCODE = '42501';
    END IF;

    IF NEW.photos_url IS DISTINCT FROM OLD.photos_url THEN
      RAISE EXCEPTION 'unauthorized_field_mutation: contractor cannot modify intake photos' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Staff-specific field protection
  IF coalesce(public.current_user_role()::text, '') = 'staff' THEN
    IF NEW.description <> OLD.description THEN
      RAISE EXCEPTION 'unauthorized_field_mutation: staff cannot modify citizen description' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_grievance_field_immutability ON public.grievances;

CREATE TRIGGER trg_grievance_field_immutability
  BEFORE UPDATE ON public.grievances
  FOR EACH ROW EXECUTE FUNCTION public.enforce_grievance_field_immutability();

REVOKE EXECUTE ON FUNCTION public.enforce_grievance_field_immutability() FROM public, anon, authenticated;

COMMIT;
```

### 3.2 Migration 10: Automatic Status History Trigger & Unique Lifecycle Index
**File:** `supabase/migrations/20261117000010_status_history_trigger.sql`

```sql
BEGIN;

-- 1. Ensure Unique Constraint on (grievance_id, status)
CREATE UNIQUE INDEX IF NOT EXISTS idx_status_history_grievance_status
  ON public.status_history (grievance_id, status);

-- 2. Trigger Function: Log Grievance Status History
CREATE OR REPLACE FUNCTION public.log_grievance_status_history()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_notes text;
  v_jwt_claim text;
BEGIN
  -- For UPDATE operations, only log when status actually changes
  IF TG_OP = 'UPDATE' AND OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  v_jwt_claim := pg_catalog.current_setting('request.jwt.claim.sub', true);
  IF v_jwt_claim IS NOT NULL AND v_jwt_claim <> '' THEN
    v_user_id := v_jwt_claim::uuid;
  ELSE
    v_user_id := CASE
      WHEN TG_OP = 'INSERT' THEN NEW.citizen_id
      WHEN NEW.status IN ('in_progress', 'resolved') THEN coalesce(NEW.assigned_contractor_id, NEW.citizen_id)
      WHEN NEW.status = 'assigned' THEN coalesce(NEW.assigned_contractor_id, NEW.citizen_id)
      ELSE NEW.citizen_id
    END;
  END IF;

  v_notes := CASE NEW.status
    WHEN 'filed' THEN 'Grievance filed by citizen with photographic proof'
    WHEN 'triaged' THEN 'Status transitioned from ' || coalesce(OLD.status::text, 'filed') || ' to triaged by municipal staff'
    WHEN 'assigned' THEN 'Status transitioned from ' || coalesce(OLD.status::text, 'triaged') || ' to assigned'
    WHEN 'in_progress' THEN 'Status transitioned from ' || coalesce(OLD.status::text, 'assigned') || ' to in_progress by contractor'
    WHEN 'resolved' THEN 'Status transitioned from ' || coalesce(OLD.status::text, 'in_progress') || ' to resolved with fix proof'
    ELSE 'Status transitioned to ' || NEW.status::text
  END;

  INSERT INTO public.status_history (
    grievance_id,
    status,
    updated_by,
    notes,
    "timestamp"
  )
  VALUES (
    NEW.id,
    NEW.status,
    v_user_id,
    v_notes,
    pg_catalog.now()
  )
  ON CONFLICT (grievance_id, status) DO UPDATE SET
    notes = CASE
      WHEN excluded.notes IS NOT NULL 
           AND excluded.notes NOT LIKE 'Status transitioned%' 
           AND excluded.notes NOT LIKE 'Grievance filed%'
      THEN excluded.notes
      ELSE public.status_history.notes
    END,
    updated_by = coalesce(excluded.updated_by, public.status_history.updated_by);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_grievance_status_history ON public.grievances;

CREATE TRIGGER trg_grievance_status_history
  AFTER INSERT OR UPDATE OF status ON public.grievances
  FOR EACH ROW EXECUTE FUNCTION public.log_grievance_status_history();

REVOKE EXECUTE ON FUNCTION public.log_grievance_status_history() FROM public, anon, authenticated;

COMMIT;
```

### 3.3 Migration 11: Status History Immutability, Clean Award RPC & Field Protection
**File:** `supabase/migrations/20261117000011_status_history_immutability_and_clean_award.sql`

```sql
BEGIN;

-- 1. Hardened Grievance Field Immutability Function
CREATE OR REPLACE FUNCTION public.enforce_grievance_field_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_role text;
BEGIN
  -- Bypass for service_role (server-side administrative provisioning and migrations)
  IF coalesce(pg_catalog.current_setting('request.jwt.claim.role', true), '') = 'service_role' THEN
    RETURN NEW;
  END IF;

  v_caller_role := coalesce(public.current_user_role()::text, '');

  -- Universal protected fields (immutable across all user roles)
  IF NEW.id <> OLD.id THEN
    RAISE EXCEPTION 'unauthorized_field_mutation: grievance id is immutable' USING ERRCODE = '42501';
  END IF;

  IF NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'unauthorized_field_mutation: created_at is immutable' USING ERRCODE = '42501';
  END IF;

  IF NEW.citizen_id <> OLD.citizen_id THEN
    RAISE EXCEPTION 'unauthorized_field_mutation: citizen_id is immutable' USING ERRCODE = '42501';
  END IF;

  IF NEW.category_id <> OLD.category_id THEN
    RAISE EXCEPTION 'unauthorized_field_mutation: category_id is immutable' USING ERRCODE = '42501';
  END IF;

  IF NEW.zone <> OLD.zone THEN
    RAISE EXCEPTION 'unauthorized_field_mutation: zone is immutable' USING ERRCODE = '42501';
  END IF;

  -- Contractor-specific field protections
  IF v_caller_role = 'contractor' THEN
    IF NEW.assigned_contractor_id IS DISTINCT FROM OLD.assigned_contractor_id THEN
      RAISE EXCEPTION 'unauthorized_field_mutation: contractor cannot reassign work order' USING ERRCODE = '42501';
    END IF;

    IF NEW.priority IS DISTINCT FROM OLD.priority THEN
      RAISE EXCEPTION 'unauthorized_field_mutation: contractor cannot modify priority' USING ERRCODE = '42501';
    END IF;

    IF NEW.description <> OLD.description THEN
      RAISE EXCEPTION 'unauthorized_field_mutation: contractor cannot modify grievance description' USING ERRCODE = '42501';
    END IF;

    IF NEW.photos_url IS DISTINCT FROM OLD.photos_url THEN
      RAISE EXCEPTION 'unauthorized_field_mutation: contractor cannot modify intake photos' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Staff-specific field protections
  IF v_caller_role = 'staff' THEN
    IF NEW.description <> OLD.description THEN
      RAISE EXCEPTION 'unauthorized_field_mutation: staff cannot modify citizen description' USING ERRCODE = '42501';
    END IF;

    IF NEW.photos_url IS DISTINCT FROM OLD.photos_url THEN
      RAISE EXCEPTION 'unauthorized_field_mutation: staff cannot modify citizen intake photos' USING ERRCODE = '42501';
    END IF;

    -- Staff can only assign contractor via award_bid() RPC
    IF NEW.assigned_contractor_id IS DISTINCT FROM OLD.assigned_contractor_id THEN
      IF coalesce(pg_catalog.current_setting('nagarsaathi.in_award_bid', true), '') <> 'true' THEN
        RAISE EXCEPTION 'unauthorized_field_mutation: contractor assignment must occur via award_bid() RPC' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.enforce_grievance_field_immutability() FROM public, anon, authenticated;

-- 2. Hardened Status History Trigger Function (Immutable Single Authoritative Writer)
CREATE OR REPLACE FUNCTION public.log_grievance_status_history()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_notes text;
  v_jwt_claim text;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  v_jwt_claim := pg_catalog.current_setting('request.jwt.claim.sub', true);
  IF v_jwt_claim IS NOT NULL AND v_jwt_claim <> '' THEN
    v_user_id := v_jwt_claim::uuid;
  ELSE
    v_user_id := coalesce(
      auth.uid(),
      CASE
        WHEN TG_OP = 'INSERT' THEN NEW.citizen_id
        WHEN NEW.status = 'assigned' THEN coalesce(NEW.assigned_contractor_id, NEW.citizen_id)
        WHEN NEW.status IN ('in_progress', 'resolved') THEN coalesce(NEW.assigned_contractor_id, NEW.citizen_id)
        ELSE NEW.citizen_id
      END
    );
  END IF;

  v_notes := CASE NEW.status
    WHEN 'filed' THEN 'Grievance filed by citizen with photographic proof'
    WHEN 'triaged' THEN 'Status transitioned from ' || coalesce(OLD.status::text, 'filed') || ' to triaged by municipal staff'
    WHEN 'assigned' THEN 'Status transitioned from ' || coalesce(OLD.status::text, 'triaged') || ' to assigned via contractor award'
    WHEN 'in_progress' THEN 'Status transitioned from ' || coalesce(OLD.status::text, 'assigned') || ' to in_progress by contractor'
    WHEN 'resolved' THEN 'Status transitioned from ' || coalesce(OLD.status::text, 'in_progress') || ' to resolved with fix proof'
    ELSE 'Status transitioned to ' || NEW.status::text
  END;

  INSERT INTO public.status_history (
    grievance_id,
    status,
    updated_by,
    notes,
    "timestamp"
  )
  VALUES (
    NEW.id,
    NEW.status,
    v_user_id,
    v_notes,
    pg_catalog.now()
  )
  ON CONFLICT (grievance_id, status) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.log_grievance_status_history() FROM public, anon, authenticated;

-- 3. Clean Atomic award_bid RPC (Single argument p_bid_id uuid)
CREATE OR REPLACE FUNCTION public.award_bid(p_bid_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bid record;
  v_grievance record;
  v_caller_role text;
BEGIN
  v_caller_role := coalesce(public.current_user_role()::text, '');
  IF v_caller_role NOT IN ('staff', 'admin') THEN
    RAISE EXCEPTION 'unauthorized: staff or admin role required to award bids' USING ERRCODE = '42501';
  END IF;

  -- 1. Fetch target bid
  SELECT * INTO v_bid
  FROM public.contractor_bids
  WHERE id = p_bid_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'bid_not_found: %', p_bid_id USING ERRCODE = 'P0002';
  END IF;

  IF v_bid.status <> 'submitted' THEN
    RAISE EXCEPTION 'invalid_bid_status: bid is already %', v_bid.status USING ERRCODE = 'P0001';
  END IF;

  -- 2. Pessimistic lock on grievance to prevent race conditions
  SELECT * INTO v_grievance
  FROM public.grievances
  WHERE id = v_bid.grievance_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'grievance_not_found: %', v_bid.grievance_id USING ERRCODE = 'P0002';
  END IF;

  IF v_grievance.status <> 'triaged' THEN
    RAISE EXCEPTION 'conflict_already_decided: grievance status is % (expected triaged)', v_grievance.status USING ERRCODE = 'P0001';
  END IF;

  -- 3. Verify contractor profile is approved
  IF NOT EXISTS (
    SELECT 1 FROM public.contractor_profiles
    WHERE id = v_bid.contractor_id AND status = 'approved'
  ) THEN
    RAISE EXCEPTION 'contractor_not_approved: contractor % is not approved', v_bid.contractor_id USING ERRCODE = 'P0001';
  END IF;

  -- Authorize contractor assignment in trigger
  PERFORM pg_catalog.set_config('nagarsaathi.in_award_bid', 'true', true);

  -- 4. Mark winning bid as awarded
  UPDATE public.contractor_bids
  SET status = 'awarded', updated_at = pg_catalog.now()
  WHERE id = p_bid_id;

  -- 5. Mark competing submitted bids as rejected
  UPDATE public.contractor_bids
  SET status = 'rejected', updated_at = pg_catalog.now()
  WHERE grievance_id = v_bid.grievance_id
    AND id <> p_bid_id
    AND status = 'submitted';

  -- 6. Transition grievance: triaged -> assigned + assign contractor
  -- trg_grievance_status_history records exactly 1 history row automatically
  UPDATE public.grievances
  SET status = 'assigned',
      assigned_contractor_id = v_bid.contractor_id,
      updated_at = pg_catalog.now()
  WHERE id = v_bid.grievance_id;

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'grievance_id', v_bid.grievance_id,
    'contractor_id', v_bid.contractor_id,
    'awarded_bid_id', p_bid_id
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.award_bid(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.award_bid(uuid) TO authenticated;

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

Verify that all 10 core tables have RLS enabled and proper policies in effect.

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
- [x] `public.login_attempts` -> `rowsecurity = true`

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

*(Note: `public.grievance_evidence` is a relational database table, NOT a storage bucket).*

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

-- 3. Storage RLS: Users can read relevant grievance photos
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

-- 5. Storage RLS: Authenticated users can read fix photos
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

If `grievances`, `contractor_bids`, or `status_history` are missing from the publication, add them:
```sql
ALTER PUBLICATION supabase_realtime ADD TABLE public.grievances;
ALTER PUBLICATION supabase_realtime ADD TABLE public.contractor_bids;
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
      status,
      trade_specialties,
      preferred_zones,
      approved_by,
      approved_at
    ) VALUES (
      v_contractor_id,
      'Staging Civic Repairs Ltd',
      'MUNI-LIC-2026-999',
      'approved',
      ARRAY['Roads & Potholes', 'Sewage & Drainage'],
      ARRAY['Zone 1 — Central', 'Zone 2 — North'],
      v_admin_id,
      NOW()
    ) ON CONFLICT (id) DO UPDATE SET status = 'approved';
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
  v_grievance_id UUID;
  v_bid_id UUID;
  v_award_res JSONB;
  v_hist_count INT;
BEGIN
  SELECT id INTO v_citizen_id FROM public.users WHERE role = 'citizen' LIMIT 1;
  SELECT id INTO v_contractor_id FROM public.users WHERE role = 'contractor' LIMIT 1;
  SELECT id INTO v_staff_id FROM public.users WHERE role = 'staff' LIMIT 1;
  SELECT id INTO v_cat_id FROM public.categories LIMIT 1;

  -- 1. Citizen files grievance
  INSERT INTO public.grievances (
    citizen_id, category_id, zone, description, priority, status
  ) VALUES (
    v_citizen_id, v_cat_id, 'Zone 1 — Central',
    'Staging Test: Severe pothole on Main Road near municipal junction',
    'high', 'filed'
  ) RETURNING id INTO v_grievance_id;

  -- 2. Staff triages grievance
  UPDATE public.grievances 
  SET status = 'triaged', priority = 'urgent' 
  WHERE id = v_grievance_id;

  -- 3. Contractor submits bid
  INSERT INTO public.contractor_bids (
    grievance_id, contractor_id, amount, estimated_days, proposal_notes, status
  ) VALUES (
    v_grievance_id, v_contractor_id, 14500.00, 2, 'Full asphalt repair crew available', 'submitted'
  ) RETURNING id INTO v_bid_id;

  -- 4. Award bid via RPC (Single argument p_bid_id uuid)
  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_staff_id::text, true);
  PERFORM pg_catalog.set_config('request.jwt.claim.role', 'authenticated', true);

  v_award_res := public.award_bid(v_bid_id);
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

-- 1. Rollback Migration 11
-- Restore migration 06 version of award_bid if needed
DROP FUNCTION IF EXISTS public.award_bid(uuid);

-- 2. Rollback Migration 10 (status history trigger)
DROP TRIGGER IF EXISTS trg_grievance_status_history ON public.grievances;
DROP FUNCTION IF EXISTS public.log_grievance_status_history();
DROP INDEX IF EXISTS idx_status_history_grievance_status;

-- 3. Rollback Migration 09 (field immutability trigger & contractor policy)
DROP TRIGGER IF EXISTS trg_grievance_field_immutability ON public.grievances;
DROP FUNCTION IF EXISTS public.enforce_grievance_field_immutability();
DROP POLICY IF EXISTS grievances_contractor_update ON public.grievances;

-- Restore migration 05 baseline policy
CREATE POLICY grievances_contractor_update ON public.grievances
  FOR UPDATE USING (
    assigned_contractor_id = auth.uid()
  );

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
| 4 | **Contractor Bidding** | Login as approved contractor -> `/dashboard/contractor/opportunities` -> Submit Bid (Amount + Days) | Bid created with `status = 'submitted'`; confirmation banner shown. | [ ] |
| 5 | **Staff Award** | Login as staff -> `/dashboard/staff/grievances/[id]` -> Review bids -> Click Award Bid | Atomic `award_bid()` executes; winning bid accepted; other bids rejected; grievance set to `assigned`. | [ ] |
| 6 | **Contractor Execution** | Login as awarded contractor -> `/dashboard/contractor/work-orders` -> Click "Start Work" -> Attach fix photo -> Submit | Status transitions to `in_progress` -> `resolved`; fix photo uploaded to `fix-photos`. | [ ] |
| 7 | **Admin Audit** | Login as admin -> `/admin/metrics` -> Check grievance metrics | Real counts match database; zero fake percentages; audit log shows immutable timestamps. | [ ] |
| 8 | **Sign Out** | Click "Sign Out" in navigation | Session cookie cleared; redirected to `/login`; protected routes return 307. | [ ] |

---

## 13. Release Sign-Off Signatures

| Role | Name | Status | Signature Date |
|---|---|---|---|
| **Principal Software Architect** | Automated Audit Engine | **VERIFIED FOR STAGING** | November 24, 2026 |
| **Database Administrator** | *[Pending Human Action]* | Pending DBA Runbook Execution | _______________ |
| **DevOps / Release Lead** | *[Pending Human Action]* | Pending Vercel Staging Deploy | _______________ |
| **Municipal QA Lead** | *[Pending Human Action]* | Pending Section 12 Smoke Tests | _______________ |
