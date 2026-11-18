# NagarSaathi: Production Release Checklist & Operational Runbook

**Document Reference:** `DOC-NAGAR-2026-REL-01`  
**Execution Date:** November 18, 2026  
**Project:** NagarSaathi ("Companion for Civic Change")  
**Target Release:** v1.0.0-GA (General Availability)  
**Author:** Principal Software Architect, QA Lead & DevOps Engineer  
**Status:** ACTIONABLE RUNBOOK (Gated on BLK-01 & BLK-02)

---

## 1. Release Approval Gates

Before initiating the production deployment, each domain lead must sign off on their respective gate:

- [x] **Engineering Gate (Architect):** Zero mock stores (`useNagarSaathiStore` removed across all 25 routes); clean Next.js 15 build with 31 routes; strict TypeScript passing.
- [x] **Security Gate (SecOps):** 18/18 WASM PG17 security tests passed; 58/58 demo hardening checks passed; sealed contractor bidding enforced; RLS immutable status triggers active; HMAC signed dev sessions fail-closed in production.
- [x] **QA Gate (Test Lead):** 63/63 Playwright E2E tests passing across all 9 journey specifications.
- [ ] **Database Ops Gate (DBA):** Forward migrations 09, 10, and 11 executed on remote production Supabase (`qaapxtbrqdibtuceqphc`). *(Pending BLK-01)*
- [ ] **Infrastructure Gate (DevOps):** Dedicated staging Supabase project provisioned and linked to Vercel preview branch. *(Pending BLK-02)*

---

## 2. Phase 1: Pre-Flight Database Migration Execution (DBA)

The designated Database Administrator must perform this phase before triggering the Vercel deployment:

1. [ ] **Pre-Migration Snapshot:** In the Supabase Dashboard, create a manual backup/snapshot of project `qaapxtbrqdibtuceqphc`.
2. [ ] **Execute Consolidated Migration Script:** Open the Supabase SQL Editor and execute the following atomic transaction:
   ```sql
   BEGIN;
   -- Migration 09: Fix contractor update RLS & sealed bidding
   DROP POLICY IF EXISTS "Contractors can update own profile" ON public.contractor_profiles;
   CREATE POLICY "Contractors can update own profile" ON public.contractor_profiles
     FOR UPDATE USING (auth.uid() = user_id)
     WITH CHECK (auth.uid() = user_id AND verification_status = (SELECT verification_status FROM public.contractor_profiles WHERE user_id = auth.uid()));

   -- Migration 10: Status history trigger
   CREATE OR REPLACE FUNCTION public.sync_grievance_status_history()
   RETURNS TRIGGER AS $$
   BEGIN
     IF (TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status) THEN
       INSERT INTO public.status_history (grievance_id, old_status, new_status, changed_by, notes)
       VALUES (NEW.id, OLD.status, NEW.status, auth.uid(), 'Automated status change via workflow');
     END IF;
     RETURN NEW;
   END;
   $$ LANGUAGE plpgsql SECURITY DEFINER;

   -- Migration 11: Status history immutability & clean award
   CREATE OR REPLACE FUNCTION public.enforce_status_history_immutability()
   RETURNS TRIGGER AS $$
   BEGIN
     RAISE EXCEPTION 'status_history records are immutable and cannot be updated or deleted'
     USING ERRCODE = '20000';
   END;
   $$ LANGUAGE plpgsql;

   DROP TRIGGER IF EXISTS trg_status_history_no_update ON public.status_history;
   CREATE TRIGGER trg_status_history_no_update
   BEFORE UPDATE ON public.status_history
   FOR EACH ROW EXECUTE FUNCTION public.enforce_status_history_immutability();

   DROP TRIGGER IF EXISTS trg_status_history_no_delete ON public.status_history;
   CREATE TRIGGER trg_status_history_no_delete
   BEFORE DELETE ON public.status_history
   FOR EACH ROW EXECUTE FUNCTION public.enforce_status_history_immutability();

   COMMIT;
   ```
3. [ ] **Verify Execution:**
   ```sql
   SELECT count(*) FROM pg_trigger WHERE tgname IN ('trg_status_history_no_update', 'trg_status_history_no_delete');
   ```
   *Expected Result:* `2`

---

## 3. Phase 2: Vercel Production Environment Configuration (DevOps)

1. [ ] **Set Environment Variables in Vercel:**
   - [ ] `NEXT_PUBLIC_SUPABASE_URL` = `https://qaapxtbrqdibtuceqphc.supabase.co`
   - [ ] `NEXT_PUBLIC_SUPABASE_ANON_KEY` = `<Production Anon Key>`
   - [ ] `SUPABASE_SERVICE_ROLE_KEY` = `<Production Service Role Key>` (Scoped to Server-Only / Sensitive)
   - [ ] `NEXT_PUBLIC_APP_URL` = `https://nagarsaathi.gov.in` (or production alias)
   - [ ] `NODE_ENV` = `production`
   - [ ] `DEMO_AUTH_ENABLED` = `false`
2. [ ] **Verify Build Settings:**
   - Framework: `Next.js`
   - Build Command: `npm run build`
   - Output Directory: `.next`
   - Install Command: `npm install`
3. [ ] **Trigger Production Build:**
   - Merge approved release PR into `main` branch or trigger manual deployment via Vercel CLI (`vercel --prod`).

---

## 4. Phase 3: Post-Deployment Smoke Test Protocol (QA)

Execute the following live verification tests against the newly deployed production URL:

### 4.1. Public & Security Smoke Tests
- [ ] **Landing Page Inspection:** Navigate to `/`. Verify no "Demo", "Prototype", or simulated badges appear.
- [ ] **Persona Removal:** Navigate to `/login`. Verify that persona click-to-login buttons are completely absent.
- [ ] **Demo Route Blocking:** Attempt to send an HTTP POST with demo session cookies to Server Actions; verify response returns `401 Unauthorized`.
- [ ] **SSL & Headers:** Verify response headers include `X-Frame-Options: DENY` and `X-Content-Type-Options: nosniff`.

### 4.2. Citizen Journey Smoke Test
- [ ] Register a new citizen account via `/register`.
- [ ] Verify confirmation email or sign in directly.
- [ ] Access `/dashboard/citizen`. Verify honest empty state: *"No grievances reported yet"*.
- [ ] Navigate to `/dashboard/citizen/grievances/new`. Verify Category and Zone dropdowns populate correctly.
- [ ] Submit a test grievance (e.g., "Broken streetlight near Ward Office").
- [ ] Verify ticket appears in `/dashboard/citizen/grievances` with status `submitted`.

### 4.3. Staff Journey Smoke Test
- [ ] Log in with an authorized staff account.
- [ ] Access `/dashboard/staff/queue`.
- [ ] Locate the submitted test grievance and transition status to `bidding_open`.
- [ ] Confirm timeline displays the update and status transition is recorded.

### 4.4. Contractor Journey Smoke Test
- [ ] Log in with a verified contractor account.
- [ ] Navigate to `/dashboard/contractor/opportunities`.
- [ ] Locate the open grievance and submit a competitive bid.
- [ ] Log in with a *second* contractor account; verify the first contractor's bid amount is invisible (sealed bidding check).

### 4.5. Admin Journey Smoke Test
- [ ] Log in with an administrator account.
- [ ] Access `/admin`. Verify real-time database aggregations render without error.
- [ ] Access `/admin/contractors` and verify contractor verification toggles function properly.

---

## 5. Rollback Plan & Incident Response

### 5.1. Rollback Triggers
Initiate immediate rollback if any of the following occur within the first 60 minutes of release:
- Error rate exceeds **1.0%** of total requests.
- Next.js serverless functions consistently time out (> 15 seconds) when querying Supabase.
- Critical security breach or RLS policy failure reported.
- Unhandled exceptions occur during citizen grievance submission.

### 5.2. Rollback Execution Steps
1. **Frontend Rollback (Instant):**
   - Open Vercel Dashboard > Deployments.
   - Locate the previous stable deployment.
   - Click the context menu `...` and select **Promote to Production**. Instant rollback completes in < 5 seconds.
2. **Database Reversion (if migrations 09–11 must be backed out):**
   ```sql
   BEGIN;
   DROP TRIGGER IF EXISTS trg_status_history_no_update ON public.status_history;
   DROP TRIGGER IF EXISTS trg_status_history_no_delete ON public.status_history;
   DROP FUNCTION IF EXISTS public.enforce_status_history_immutability();
   COMMIT;
   ```
3. **Post-Incident Review:** Document root causes, failure modes, and mitigation actions in `INCIDENT_LOG.md`.

---

## 6. Final Sign-Off Block

| Role | Name | Status | Signature Date |
| :--- | :--- | :--- | :--- |
| **Principal Architect** | Lead Architect | **APPROVED** | 2026-11-18 |
| **QA Lead** | Automated Test Lead | **APPROVED** | 2026-11-18 |
| **Security Architect** | Lead SecOps | **APPROVED** | 2026-11-18 |
| **Database Administrator**| Production DBA | **PENDING (BLK-01)** | ____________ |
| **DevOps Release Lead** | Release Engineer | **PENDING (BLK-02)** | ____________ |
