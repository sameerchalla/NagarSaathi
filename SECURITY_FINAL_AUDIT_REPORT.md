# NagarSaathi: Final Security Audit & Penetration Review Report

**Document Reference:** `DOC-NAGAR-2026-SEC-01-REV2`  
**Audit & Revision Date:** November 19, 2026  
**Project:** NagarSaathi ("Companion for Civic Change")  
**Security Level:** Municipal Public Civic Infrastructure  
**Author:** Lead Database Security Architect & Independent Release Auditor  
**Verification Status:** VERIFIED LOCALLY AGAINST PGLITE WASM PG17; NOT VERIFIED AGAINST HOSTED SUPABASE  
**Operational Status:** CONDITIONALLY CLEARED FOR STAGING (Pending BLK-01 & BLK-02)

---

## 1. Executive Summary & Audit Reconciliations

This report documents the independent security review, threat model analysis, and vulnerability remediation for the NagarSaathi platform.

Previous reports prematurely claimed "zero vulnerabilities" based on local PGlite test execution. During the independent Phase 5 and Phase 6 audits, several critical security deficiencies were identified and remediated in the application code:

| Finding ID | Severity | Vector | Finding Description | Remediation Implemented | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **SEC-06** | **High** | Secret Management | `lib/demo-session.ts` line 122 fell back to `SUPABASE_SERVICE_ROLE_KEY` when `DEMO_SESSION_SECRET` was unset, potentially exposing the service role key to HMAC token operations. | Removed fallback entirely. Gated secret lookup strictly to `DEMO_SESSION_SECRET` (min 32 chars). | **RESOLVED** |
| **SEC-07** | **High** | Mutation Security | `actions/grievances.ts` (line 133) and `actions/auth.ts` (line 457) swallowed database errors when `isDemoAuthAllowed()` was true, falsely returning success to callers. | Removed error-swallowing branches. Mutations now return genuine database errors honestly. | **RESOLVED** |
| **SEC-08** | **Medium** | Data Integrity | `actions/grievances.ts` hardcoded fake fallback categories with synthetic UUIDs and fabricated zones, bypassing database constraints. | Removed fabricated arrays. Added honest setup/alert states when reference tables are unseeded. | **RESOLVED** |
| **SEC-09** | **Medium** | Serverless Architecture | `globalThis` in-memory demo session revocation maps are process-local and do not persist across distributed Vercel serverless function instances. | Isolated demo authentication to local dev/test only. Gated production identity strictly to Supabase Auth. | **RESOLVED** |
| **SEC-10** | **Low** | Storage Specs | Previous report documented a fictitious 10MB `grievance-evidence` bucket instead of the canonical 2-bucket architecture. | Reconciled documentation to canonical `grievance-photos` and `fix-photos` (5MB limits, private). | **RESOLVED** |

---

## 2. Test Suite Execution & Verification Scorecard

The local security posture has been verified through three automated test suites:

| Suite Name | Command | Tests Run | Result | Exit Code | Scope / Coverage |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **PGlite WASM Security Suite** | `npm run test:security` | **18 / 18** | **PASS** | `0` | PostgreSQL 17 DDL, triggers, RLS, status immutability, `award_bid()` |
| **Demo Hardening Suite** | `npm run test:demo-hardening` | **58 / 58** | **PASS** | `0` | HMAC-SHA256 signing, replay rejection, URI redirect defense, env matrix |
| **Security Regression Audit** | `npm run test:regression` | **28 / 28** | **PASS** | `0` | Secret isolation, reference integrity, non-fabrication, PGlite lifecycle |

### Limitations of Local Testing
- **Local PGlite:** Validates PostgreSQL 17 relational logic and RLS syntax within WASM. It does NOT validate hosted Supabase Auth (GoTrue service), S3 Storage API presigned URL generation, or Realtime WebSocket authorization.
- **Hosted Validation Required:** Full security certification cannot be awarded until staging deployment undergoes live hosted validation.

---

## 3. Row-Level Security (RLS) Policy Audit

PostgreSQL RLS is enabled and forced on all 10 canonical relations (`architecture.md` §3):

```
CANONICAL RLS POLICY MATRIX
══════════════════════════════════════════════════════════════════════════════════════
Table Name              SELECT Policy Scoping           INSERT/UPDATE Policy Scoping
──────────────────────────────────────────────────────────────────────────────────────
users                   id = auth.uid() OR admin        id = auth.uid() (name only; role immutable)
categories              auth.uid() IS NOT NULL          No client writes (service-role/seed only)
zones                   auth.uid() IS NOT NULL          No client writes (service-role/seed only)
contractor_profiles     Owner, Staff (approved only),   Owner INSERT (status='pending');
                        Admin (all)                     Owner UPDATE (only when pending/rejected); Admin
grievances              Citizen owner, Staff (all),     Citizen INSERT (status='filed', no priority);
                        Contractor (matching/assigned), Staff UPDATE (triaged/assigned);
                        Admin (all)                     Contractor UPDATE (assigned/in_progress)
contractor_bids         Contractor owner (own bids),    Approved contractor INSERT (triaged only);
                        Staff (all bids on triage),     Staff UPDATE (awarded/rejected via award_bid);
                        Admin (all)                     Admin
status_history          Citizen owner, Contractor,      Trigger-only (INSERT trg_grievance_status_history);
                        Staff, Admin                    NO UPDATE / NO DELETE policies exist (APPEND ONLY)
login_attempts          NO CLIENT ACCESS                Service-role only (lib/rate-limit.ts)
upload_reservations     citizen_id = auth.uid()         citizen_id = auth.uid() (INSERT/consume)
grievance_evidence      Parties to grievance, Staff     Uploader INSERT only
══════════════════════════════════════════════════════════════════════════════════════
```

---

## 4. Status History & Immutability Enforcement

Municipal compliance requires that civic grievance workflows maintain a tamper-evident audit history.

1. **Trigger-Based Single Authoritative Writer:**
   - In Migration 10 and 11, `trg_grievance_status_history` on `public.grievances` logs transitions automatically within the same atomic transaction.
   - When a status change occurs (`OLD.status IS DISTINCT FROM NEW.status`), exactly one history record is inserted with `ON CONFLICT (grievance_id, status) DO NOTHING`.
2. **Field Immutability Trigger:**
   - `trg_grievance_field_immutability` prevents tampering with core fields (`id`, `created_at`, `citizen_id`, `category_id`, `zone`).
   - Contractor assignment cannot be updated directly; it is strictly restricted to the `award_bid()` RPC via the session-local flag `nagarsaathi.in_award_bid`.
3. **No Direct Mutations:**
   - No `UPDATE` or `DELETE` RLS policies exist on `public.status_history`. Direct update attempts return 0 rows affected.

---

## 5. Storage Security & Boundary Isolation

1. **Private Bucket Configuration:**
   - `grievance-photos` and `fix-photos` are configured as private (`public = false`) with 5MB object size limits and whitelisted MIME types (`image/webp`, `image/jpeg`, `image/png`).
2. **Object Ownership RLS:**
   - Storage objects in `grievance-photos` require ownership of the target grievance or an active, unconsumed reservation in `public.grievance_upload_reservations`.
   - Storage objects in `fix-photos` require that the uploader is the assigned contractor on an active grievance.
3. **Signed URLs:**
   - Images are rendered via time-limited signed URLs minted server-side with a 60-minute TTL. No public storage URLs are permitted.

---

## 6. Web Application Security Hardening

1. **Open Redirect Defense (`lib/auth-redirect.ts`):**
   - Validates all `next` and `redirectTo` query parameters. Rejects absolute URLs (`http:`, `https:`), protocol-relative URLs (`//`, `///`), backslash bypasses (`/\`, `\`), CRLF characters, and null bytes.
   - Restricts role-specific redirects (e.g., a citizen is redirected to `/dashboard/citizen` if attempting to reach `/admin`).
2. **Privileged Credential Isolation:**
   - `SUPABASE_SERVICE_ROLE_KEY` is confined exclusively to `lib/supabase/admin.ts` (guarded with `import "server-only"`).
   - The service role client is used solely by `lib/rate-limit.ts` to query and insert `public.login_attempts`. It is never exposed to client bundles or used in grievance/bid server actions.

---

## 7. Security Audit Sign-Off & Next Steps

The local codebase is **CONDITIONALLY CLEARED FOR STAGING**. Final security sign-off is gated upon:
1. Executing migrations 09, 10, 11 on the hosted staging database (BLK-01).
2. Verifying hosted Supabase Storage signed URL delivery and GoTrue Auth session refresh under staging conditions.
