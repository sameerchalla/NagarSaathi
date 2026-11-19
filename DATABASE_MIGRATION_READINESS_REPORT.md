# NagarSaathi: Database Migration Readiness & Schema Operations Report

**Document Reference:** `DOC-NAGAR-2026-DBM-01-REV2`  
**Audit & Revision Date:** November 19, 2026  
**Project:** NagarSaathi ("Companion for Civic Change")  
**Target Engine:** PostgreSQL 17 (Supabase Managed Architecture)  
**Author:** Lead Database Security Architect & Independent Release Auditor  
**Verification Status:** VERIFIED AGAINST LOCAL DATABASE TESTS (PGlite WASM PG17); NOT VERIFIED AGAINST HOSTED SUPABASE  
**Operational Status:** BLOCKED ON REMOTE APPLICATION (BLK-01: Migrations 09, 10, 11 pending on hosted database)

---

## 1. Executive Summary & Audit Reconciliations

This report establishes the forward migration roadmap, dependency ordering, transactional rollback strategy, and operational execution protocol for the NagarSaathi database.

During the Phase 3 independent audit, a **critical discrepancy** was identified and resolved:
> **Auditor Finding (DEF-DBM-01):** The previous version of this report (§5.2) and the release checklist published a fabricated consolidated SQL snippet that referenced non-existent columns (`user_id`, `verification_status`) on `contractor_profiles` and contained a recursive RLS subquery causing infinite recursion in PostgreSQL 17. That snippet completely omitted the actual changes from migrations 09, 10, and 11.

This document replaces all fabricated snippets with the **exact, verified SQL code** extracted directly from `supabase/migrations/20261117000009_*.sql`, `20261117000010_*.sql`, and `20261117000011_*.sql`.

### Critical Operational Boundary Notice
Per governing project directives:
> **"Strictly DO NOT apply remote migrations or destructive writes to remote production Supabase (`qaapxtbrqdibtuceqphc`)."**

In compliance with this constraint, migrations 09, 10, and 11 have not been executed on the hosted remote production Supabase cluster. They are logged as external operational blocker **BLK-01**, with complete, self-contained runbooks provided herein for authorized human DBA deployment.

---

## 2. Forward Migration Inventory

The migration sequence consists of 11 sequential, timestamp-ordered SQL migration scripts:

| # | Migration File Name | Target Domain | Key Operations & Objects | Verification Status |
| :--- | :--- | :--- | :--- | :--- |
| **01** | `20261117000001_extensions_and_enums.sql` | Engine Setup | Installs `uuid-ossp`, `pgcrypto`. Defines ENUM types: `user_role`, `grievance_status` (`filed`, `triaged`, `assigned`, `in_progress`, `resolved`), `priority_level`, `profile_status`, `bid_status`, `evidence_type`. | VERIFIED LOCALLY |
| **02** | `20261117000002_core_tables.sql` | DDL Schema | Creates `users`, `categories`, `zones`, `contractor_profiles`, `grievances`, `contractor_bids`, `status_history`, `login_attempts`, `grievance_upload_reservations`, `grievance_evidence`. | VERIFIED LOCALLY |
| **03** | `20261117000003_functions_and_triggers.sql` | Business Triggers | Creates `handle_new_user()`, `handle_user_confirmed()`, `set_updated_at()`, `enforce_grievance_transition()`, `current_user_role()`. | VERIFIED LOCALLY |
| **04** | `20261117000004_indexes.sql` | Performance | Creates B-tree composite indexes on `grievances(status, priority, created_at)`, `grievances(citizen_id)`, `contractor_bids(grievance_id, status)`. | VERIFIED LOCALLY |
| **05** | `20261117000005_row_level_security.sql` | Data Security | Enables RLS on all 10 relations. Deploys role-scoped policies for Citizen, Contractor, Staff, Admin. | VERIFIED LOCALLY |
| **06** | `20261117000006_rpc_and_metrics.sql` | Aggregations & Views | Creates views `v_grievance_metrics`, `v_grievances_detail`, and RPC functions `admin_get_metrics()`, `award_bid()`, `get_staff_queue_stats()`. | VERIFIED LOCALLY |
| **07** | `20261117000007_storage_buckets.sql` | Storage RLS | Provisions private buckets `grievance-photos` (5MB) and `fix-photos` (5MB). Deploys object-level policies linked to `grievances` and `grievance_upload_reservations`. | VERIFIED LOCALLY |
| **08** | `20261117000008_realtime.sql` | WebSockets | Adds `grievances`, `contractor_bids`, and `status_history` to `supabase_realtime` publication. | VERIFIED LOCALLY |
| **09** | `20261117000009_fix_contractor_update_rls_and_immutability.sql` | Security Hotfix | Eliminates recursive subquery in `grievances_contractor_update` RLS policy. Deploys `enforce_grievance_field_immutability()` function and trigger `trg_grievance_field_immutability`. | VERIFIED LOCALLY (PENDING HOSTED BLK-01) |
| **10** | `20261117000010_status_history_trigger.sql` | Audit Trigger | Creates unique index `idx_status_history_grievance_status`, trigger function `log_grievance_status_history()`, and trigger `trg_grievance_status_history` on `grievances`. | VERIFIED LOCALLY (PENDING HOSTED BLK-01) |
| **11** | `20261117000011_status_history_immutability_and_clean_award.sql` | Immutability Hardening | Hardens `enforce_grievance_field_immutability()` with `nagarsaathi.in_award_bid` session flag. Replaces `ON CONFLICT DO UPDATE` with `DO NOTHING` in `log_grievance_status_history()`. Cleans `award_bid()` RPC. | VERIFIED LOCALLY (PENDING HOSTED BLK-01) |

---

## 3. Migration Dependency Graph

```mermaid
flowchart TD
    M01[01: Extensions & Enums] --> M02[02: Core Tables DDL]
    M02 --> M03[03: Functions & Triggers]
    M02 --> M04[04: Performance Indexes]
    M02 --> M05[05: Row-Level Security]
    M02 --> M07[07: Storage Buckets]
    M03 --> M06[06: RPC & Metrics]
    M05 --> M06
    M05 --> M08[08: Realtime Publication]
    M05 --> M09[09: Contractor RLS Non-Recursive Fix]
    M03 --> M10[10: Status Trigger & Unique Index]
    M09 --> M11[11: Immutability & Clean Award RPC]
    M10 --> M11
```

---

## 4. Verification in PostgreSQL 17 (PGlite WASM)

Automated script `tests/validate-master-security.js` and `tests/security-regression-audit.js` execute migrations 01 through 11 sequentially on a clean PostgreSQL 17 WASM instance.

### Scope & Limitations of PGlite Verification
- **What is Verified:** Relational DDL, PostgreSQL 17 syntax, trigger execution, status immutability triggers, pessimistic locking (`SELECT ... FOR UPDATE`), transaction rollback, RLS policy evaluation, and SQL function permissions.
- **What is NOT Verified:** Hosted Supabase Auth PKCE flows, email dispatch via Resend, hosted S3 Storage binary transfer, and hosted Realtime logical replication via WebSockets.

---

## 5. External Operational Blocker: BLK-01 (Remote Migration Execution)

### 5.1. Description
Migrations 01 through 08 were initialized on the remote Supabase project `qaapxtbrqdibtuceqphc`. Migrations **09**, **10**, and **11** contain essential bugfixes for non-recursive contractor RLS, immutable audit triggers, and atomic bid awarding. Because this agent strictly respects boundary safety by not issuing DDL commands against live remote infrastructure, these migrations require execution by an authorized Database Administrator.

### 5.2. Preferred Execution Method: Supabase CLI
The recommended and safest method to apply migrations is using the Supabase CLI, which automatically maintains the migration ledger table (`supabase_migrations.schema_migrations`):

```bash
# Link to project (if not linked)
npx supabase link --project-ref qaapxtbrqdibtuceqphc

# Check migration status
npx supabase migration list

# Push pending migrations (09, 10, 11)
npx supabase db push
```

### 5.3. Alternative Execution Method: Supabase SQL Editor
If the DBA applies migrations manually via the Supabase Dashboard SQL Editor, they must execute the **authentic consolidated script** inside an atomic transaction AND update the migration ledger:

```sql
BEGIN;

-- ==============================================================================
-- MIGRATION 09: Fix Contractor Update RLS Recursion & Add Field Immutability
-- ==============================================================================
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

-- ==============================================================================
-- MIGRATION 10: Status History Trigger & Unique Lifecycle Index
-- ==============================================================================
CREATE UNIQUE INDEX IF NOT EXISTS idx_status_history_grievance_status
  ON public.status_history (grievance_id, status);

-- ==============================================================================
-- MIGRATION 11: Hardened Field Immutability, Immutable Trigger & Clean Award RPC
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.enforce_grievance_field_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_role text;
BEGIN
  -- Bypass for service_role
  IF coalesce(pg_catalog.current_setting('request.jwt.claim.role', true), '') = 'service_role' THEN
    RETURN NEW;
  END IF;

  v_caller_role := coalesce(public.current_user_role()::text, '');

  -- Universal protected fields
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

DROP TRIGGER IF EXISTS trg_grievance_field_immutability ON public.grievances;
CREATE TRIGGER trg_grievance_field_immutability
  BEFORE UPDATE ON public.grievances
  FOR EACH ROW EXECUTE FUNCTION public.enforce_grievance_field_immutability();

REVOKE EXECUTE ON FUNCTION public.enforce_grievance_field_immutability() FROM public, anon, authenticated;

-- Trigger Function: Immutable Log Grievance Status History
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

DROP TRIGGER IF EXISTS trg_grievance_status_history ON public.grievances;
CREATE TRIGGER trg_grievance_status_history
  AFTER INSERT OR UPDATE OF status ON public.grievances
  FOR EACH ROW EXECUTE FUNCTION public.log_grievance_status_history();

REVOKE EXECUTE ON FUNCTION public.log_grievance_status_history() FROM public, anon, authenticated;

-- Atomic award_bid RPC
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

  SELECT * INTO v_bid
  FROM public.contractor_bids
  WHERE id = p_bid_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'bid_not_found: %', p_bid_id USING ERRCODE = 'P0002';
  END IF;

  IF v_bid.status <> 'submitted' THEN
    RAISE EXCEPTION 'invalid_bid_status: bid is already %', v_bid.status USING ERRCODE = 'P0001';
  END IF;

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

  IF NOT EXISTS (
    SELECT 1 FROM public.contractor_profiles
    WHERE id = v_bid.contractor_id AND status = 'approved'
  ) THEN
    RAISE EXCEPTION 'contractor_not_approved: contractor % is not approved', v_bid.contractor_id USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_catalog.set_config('nagarsaathi.in_award_bid', 'true', true);

  UPDATE public.contractor_bids
  SET status = 'awarded', updated_at = pg_catalog.now()
  WHERE id = p_bid_id;

  UPDATE public.contractor_bids
  SET status = 'rejected', updated_at = pg_catalog.now()
  WHERE grievance_id = v_bid.grievance_id
    AND id <> p_bid_id
    AND status = 'submitted';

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

-- ==============================================================================
-- RECONCILE MIGRATION LEDGER (Avoid future CLI push conflicts)
-- ==============================================================================
INSERT INTO supabase_migrations.schema_migrations (version)
VALUES 
  ('20261117000009'),
  ('20261117000010'),
  ('20261117000011')
ON CONFLICT (version) DO NOTHING;

COMMIT;
```

### 5.4. Post-Execution Verification Query
```sql
SELECT 
  tgname AS trigger_name, 
  relname AS table_name, 
  tgenabled AS is_enabled 
FROM pg_trigger 
JOIN pg_class ON pg_trigger.tgrelid = pg_class.oid 
WHERE tgname IN ('trg_grievance_field_immutability', 'trg_grievance_status_history');
```
*Expected Output:* Exactly 2 rows returned showing `is_enabled = 'O'`.

---

## 6. Migration Readiness Verdict

The migration package is **VERIFIED LOCALLY ON POSTGRESQL 17**. Release to staging is **BLOCKED ON REMOTE APPLICATION (BLK-01)** by an authorized operator using the runbook above.
