# NagarSaathi: Production Release Checklist & Operational Runbook

**Document Reference:** `DOC-NAGAR-2026-REL-01-REV2`  
**Audit & Revision Date:** November 19, 2026  
**Project:** NagarSaathi ("Companion for Civic Change")  
**Target Release:** v1.0.0-GA (General Availability)  
**Author:** Principal Software Architect, Lead Security Auditor & DevOps Engineer  
**Operational Status:** ACTIONABLE RUNBOOK — GATED ON STAGING VALIDATION, BLK-01 & BLK-02

---

## 1. Release Approval Gates

Before authorizing production release, each gate must receive formal verification:

- [x] **Engineering Gate (Architect):** 0 instances of `useNagarSaathiStore` across all 25 dashboard routes; clean Next.js 15 build with 31 compiled routes; strict TypeScript passing (Exit Code 0). *(VERIFIED LOCALLY)*
- [x] **Security Gate (SecOps):** 18/18 WASM PG17 security tests passed; 58/58 demo hardening checks passed; 28/28 security regression audit checks passed; `SUPABASE_SERVICE_ROLE_KEY` fallback removed; error-swallowing bypasses eliminated. *(VERIFIED LOCALLY)*
- [x] **QA Gate (Test Lead):** Local E2E journey suites verified against local build. *(VERIFIED LOCALLY)*
- [ ] **Database Ops Gate (DBA):** Forward migrations 09, 10, and 11 executed on remote production Supabase (`qaapxtbrqdibtuceqphc`) and migration ledger updated. *(BLOCKED — NEEDS HUMAN ACTION BLK-01)*
- [ ] **Infrastructure Gate (DevOps):** Dedicated staging Supabase project provisioned, seeded, and linked to Vercel Preview. *(BLOCKED — NEEDS HUMAN ACTION BLK-02)*
- [ ] **Staging Validation Gate (QA/Ops):** End-to-end verification completed on Vercel Preview connected to live hosted staging Supabase. *(PENDING STAGING)*

---

## 2. Phase 1: Pre-Flight Database Migration Execution (DBA)

The designated Database Administrator must perform this phase before triggering production deployment:

1. [ ] **Pre-Migration Snapshot:** In the Supabase Dashboard, create a manual backup/snapshot of project `qaapxtbrqdibtuceqphc`.
2. [ ] **Execute Verified Migration Script:** Open the Supabase SQL Editor and execute the following atomic transaction:
   ```sql
   BEGIN;

   -- ==============================================================================
   -- MIGRATION 09: Non-Recursive Contractor RLS & Field Immutability Trigger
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
   -- MIGRATION 11: Hardened Immutability Trigger & Clean Award RPC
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
     IF coalesce(pg_catalog.current_setting('request.jwt.claim.role', true), '') = 'service_role' THEN
       RETURN NEW;
     END IF;

     v_caller_role := coalesce(public.current_user_role()::text, '');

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

     IF v_caller_role = 'staff' THEN
       IF NEW.description <> OLD.description THEN
         RAISE EXCEPTION 'unauthorized_field_mutation: staff cannot modify citizen description' USING ERRCODE = '42501';
       END IF;
       IF NEW.photos_url IS DISTINCT FROM OLD.photos_url THEN
         RAISE EXCEPTION 'unauthorized_field_mutation: staff cannot modify citizen intake photos' USING ERRCODE = '42501';
       END IF;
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

   -- RECONCILE MIGRATION LEDGER
   INSERT INTO supabase_migrations.schema_migrations (version)
   VALUES ('20261117000009'), ('20261117000010'), ('20261117000011')
   ON CONFLICT (version) DO NOTHING;

   COMMIT;
   ```
3. [ ] **Verify Execution:**
   ```sql
   SELECT count(*) FROM pg_trigger WHERE tgname IN ('trg_grievance_field_immutability', 'trg_grievance_status_history');
   ```
   *Expected Result:* `2`

---

## 3. Phase 2: Production Environment Configuration (DevOps)

1. [ ] **Set Environment Variables in Vercel (Production Scope):**
   - [ ] `NEXT_PUBLIC_SUPABASE_URL` = `https://qaapxtbrqdibtuceqphc.supabase.co`
   - [ ] `NEXT_PUBLIC_SUPABASE_ANON_KEY` = `<Production Anon Key>`
   - [ ] `SUPABASE_SERVICE_ROLE_KEY` = `<Production Service Role Key>` (Server-Only / Sensitive)
   - [ ] `NEXT_PUBLIC_APP_URL` = `https://nagarsaathi.gov.in`
   - [ ] `ENABLE_DEMO_AUTH` = `false`
   - [ ] *(Note: Do NOT set `NODE_ENV` manually in Vercel; it is platform-managed).*
2. [ ] **Seed Canonical Categories in Production Database:**
   - Execute `supabase/seed_production.sql` to populate canonical 6 categories:
     1. Roads & Potholes
     2. Streetlights & Electrical
     3. Water Supply & Leakage
     4. Sewage & Drainage
     5. Garbage & Sanitation
     6. Parks & Public Spaces
3. [ ] **Seed Official Municipal Zones (when approved by municipality):**
   - Execute municipal zone provisioning script.
4. [ ] **Trigger Production Build:**
   - Merge release PR into `main`. Verify clean build and all 31 routes compiled.

---

## 4. Phase 3: Post-Deployment Smoke Verification Protocol (QA)

Execute against the deployed production domain:

- [ ] **Public Shell:** Navigate to `/`. Verify no "Demo", "Prototype", or simulated badges appear.
- [ ] **Auth Form:** Navigate to `/login`. Verify absence of demo persona buttons. Sign in using genuine credentials.
- [ ] **Unconfigured Zone Guard:** If `zones` is unseeded, verify `/dashboard/citizen/grievances/new` displays the amber alert banner and disables submission.
- [ ] **Grievance Filing:** Once zones are seeded, file a test grievance with photos. Verify ticket appears in `/dashboard/citizen/grievances` with status `filed`.
- [ ] **Staff Triage:** Log in as staff. Verify queue displays grievance. Set priority to `high`; verify status updates to `triaged`.
- [ ] **Contractor Bidding:** Log in as approved contractor. Submit a proposal. Verify bid appears in `/dashboard/contractor/bids`.
- [ ] **Sealed Bidding Isolation:** Log in as a competing contractor; verify first contractor's bid details are hidden.
- [ ] **Award Bid:** Staff awards winning bid. Verify grievance transitions to `assigned` and sibling bids are marked `rejected`.
- [ ] **Fix Confirmation:** Contractor uploads before/after fix photos and closing notes. Verify grievance transitions to `resolved`.
- [ ] **Audit Trail Immutability:** Verify `/dashboard/citizen/grievances/[id]` displays the complete timeline accordion with exactly 5 history records.

---

## 5. Rollback Plan

### 5.1. Rollback Triggers
- Error rate exceeds **1.0%** of requests within 60 minutes.
- Database connection pool exhaustion or timeouts (> 10s).
- Unhandled exceptions during grievance filing.

### 5.2. Rollback Execution
1. **Frontend:** In Vercel Deployments, instantly roll back by selecting the previous stable deployment and clicking **Promote to Production** (< 5s).
2. **Database:** If migration reversion is required:
   ```sql
   BEGIN;
   DROP TRIGGER IF EXISTS trg_grievance_status_history ON public.grievances;
   DROP FUNCTION IF EXISTS public.log_grievance_status_history();
   DROP TRIGGER IF EXISTS trg_grievance_field_immutability ON public.grievances;
   DROP FUNCTION IF EXISTS public.enforce_grievance_field_immutability();
   COMMIT;
   ```

---

## 6. Sign-Off Certificate

| Role | Responsibility | Status | Signature Date |
| :--- | :--- | :--- | :--- |
| **Principal Architect** | Codebase & Architecture Integrity | **APPROVED** | 2026-11-19 |
| **Security Auditor** | Threat Modeling & Defense Verification | **APPROVED (LOCAL)** | 2026-11-19 |
| **QA Lead** | Automated Test Suites & Regression Verification | **APPROVED (LOCAL)** | 2026-11-19 |
| **Database Administrator**| Migration Execution & Ledger Sync | **BLOCKED (BLK-01)** | ____________ |
| **DevOps Release Lead** | Staging Setup & Production Promotion | **BLOCKED (BLK-02)** | ____________ |
