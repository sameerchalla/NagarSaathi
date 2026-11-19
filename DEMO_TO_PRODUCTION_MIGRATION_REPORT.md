# NagarSaathi: Demo-to-Production Migration Audit Report

**Document Reference:** `DOC-NAGAR-2026-MIG-01-REV2`  
**Audit & Revision Date:** November 19, 2026  
**Project:** NagarSaathi ("Companion for Civic Change")  
**Stack:** Next.js 15.5.29 App Router, React 19, TypeScript 5.8 (Strict), Tailwind CSS 3.4, Supabase (PostgreSQL 17)  
**Author:** Principal Software Architect & Lead Security Auditor  
**Verification Status:** VERIFIED LOCALLY; PENDING HOSTED STAGING CONFIRMATION

---

## 1. Executive Summary & Audit Findings

This report documents the systematic audit, elimination, and architectural remediation of all mock data, prototype stores, simulated authentication pathways, and silent error-swallowing mechanisms across the NagarSaathi codebase.

During the Phase 5 and Phase 7 independent code audits, three **major defects** were discovered in the initial migration work and remediated:

1. **DEF-AUTH-01 (Critical Secret Leak):** In `lib/demo-session.ts`, the secret resolution function fell back to `SUPABASE_SERVICE_ROLE_KEY` when `DEMO_SESSION_SECRET` was unset. Using the service role key as an HMAC signing secret for demo session tokens is a severe vulnerability.  
   *Remediation:* Fallback removed. Only an explicitly defined `DEMO_SESSION_SECRET` is accepted.
2. **DEF-MUT-01 (Error Swallowing in Mutations):** In `actions/grievances.ts` (line 133) and `actions/auth.ts` (line 457), server actions checked `isDemoAuthAllowed()` when database mutations failed, silently swallowing the database error and returning `{ ok: true }`. This caused tests to pass even when the database rejected the write.  
   *Remediation:* Removed all error-swallowing branches. Mutations now return the genuine database error honestly.
3. **DEF-REF-01 (Fabricated Categories and Zones Fallback):** In `actions/grievances.ts`, a hardcoded `CANONICAL_CATEGORIES` array with only 5 categories and synthetic UUIDs, along with a `CANONICAL_ZONES` array with 8 fabricated zones, was being returned when database queries returned 0 rows.  
   *Remediation:* Removed synthetic UUIDs and fabricated zone arrays. The system now strictly queries authoritative database tables and renders honest empty/configuration states when tables are unseeded.

Following these fixes:
- **0 instances** of `useNagarSaathiStore` remain in the application UI, layouts, or route handlers (`app/**/*.tsx` and `app/**/*.ts`).
- **0 instances** of mock grievance records or synthetic contractor profiles are displayed in production.
- **Supabase Auth** is the sole production identity provider. Authentication tokens, session cookies, and user roles are strictly authenticated against `public.users` in PostgreSQL 17.

---

## 2. Comprehensive Demo & Mock Audit Inventory

A repository-wide AST scan was verified across all application routes. The table below outlines the categorized inventory of identified items and the exact resolution applied:

| Category | Component / File Location | Prior Demo Implementation | Production Resolution Applied | Verification Status |
| :--- | :--- | :--- | :--- | :--- |
| **Auth Personas** | `app/(auth)/login/page.tsx` | Demo persona login buttons (Citizen, Contractor, Staff, Admin) clickable in UI | Persona buttons removed from production login page. Replaced with standard email/password authentication form + email verification notification. | VERIFIED LOCALLY |
| **Auth Personas** | `app/(auth)/register/page.tsx` | Quick-fill demo account forms bypassing DB | Replaced with real Supabase Auth `signUp` action writing directly to `public.users` via trigger. | VERIFIED LOCALLY |
| **Role Switcher** | `components/layout/app-shell.tsx` | `DemoRoleSwitcher` component allowing client-side role toggling | Role switcher removed from production shell. Role is strictly derived from authenticated server session (`public.users.role`). | VERIFIED LOCALLY |
| **Citizen Store** | `app/dashboard/citizen/page.tsx` | `useNagarSaathiStore` supplying mock grievance list and stats | Replaced with `getCitizenDashboardData()` querying live Supabase views. Added persistent `<h1>` header and `<SkeletonCard>` loaders. | VERIFIED LOCALLY |
| **Citizen Grievance** | `app/dashboard/citizen/grievances/page.tsx` | Mock store filtering | Integrated with `getCitizenGrievances()` returning user-filtered rows via RLS. | VERIFIED LOCALLY |
| **Citizen Creation** | `app/dashboard/citizen/grievances/new/page.tsx` | Mock store `addGrievance` mutation mutating in-memory array | Integrated with `fileGrievance` Server Action validating via Zod and inserting into `public.grievances`. | VERIFIED LOCALLY |
| **Citizen Detail** | `app/dashboard/citizen/grievances/[id]/page.tsx` | Mock lookup by ID in local Zustand store | Integrated with `getGrievanceDetail(id)` querying real database with timeline history. | VERIFIED LOCALLY |
| **Citizen Profile** | `app/dashboard/citizen/profile/page.tsx` | Mock citizen profile editing in memory | Integrated with `updateOwnName` Server Action updating `public.users`. | VERIFIED LOCALLY |
| **Staff Dashboard** | `app/dashboard/staff/page.tsx` | Mock store department queue and triage counts | Integrated with `getStaffDashboardData()` querying real Supabase views. | VERIFIED LOCALLY |
| **Staff Queue** | `app/dashboard/staff/queue/page.tsx` | Mock grievance list | Integrated with `getStaffQueue()` querying `public.grievances`. | VERIFIED LOCALLY |
| **Staff Grievance** | `app/dashboard/staff/grievances/[id]/page.tsx` | Mock workflow state changes | Integrated with `triageGrievance` and `awardBid` Server Actions. | VERIFIED LOCALLY |
| **Staff Contractors** | `app/dashboard/staff/contractors/page.tsx` | Mock contractor list | Integrated with `getApprovedContractors()` querying `public.contractor_profiles`. | VERIFIED LOCALLY |
| **Staff Profile** | `app/dashboard/staff/profile/page.tsx` | Mock staff data | Integrated with `getCurrentUser()` querying `public.users`. | VERIFIED LOCALLY |
| **Contractor Home** | `app/dashboard/contractor/page.tsx` | Mock earnings and bid counters | Integrated with `getContractorDashboardData()` querying real bids and work orders. | VERIFIED LOCALLY |
| **Contractor Bids** | `app/dashboard/contractor/bids/page.tsx` | Mock bid submission list | Integrated with `getMyBids()` querying `public.contractor_bids`. | VERIFIED LOCALLY |
| **Contractor Opps** | `app/dashboard/contractor/opportunities/page.tsx` | Mock open grievances for bidding | Integrated with `getContractorOpportunities()` filtering active `triaged` grievances. | VERIFIED LOCALLY |
| **Contractor Detail** | `app/dashboard/contractor/opportunities/[id]/page.tsx` | In-memory bid placement | Integrated with `submitBid` Server Action checking RLS and approved status. | VERIFIED LOCALLY |
| **Contractor Work** | `app/dashboard/contractor/work-orders/page.tsx` | Mock assigned work orders | Integrated with `getAssignedWorkOrders()` querying assigned grievances. | VERIFIED LOCALLY |
| **Contractor Work ID** | `app/dashboard/contractor/work-orders/[id]/page.tsx` | Mock completion and fix submission | Integrated with `startWork` and `submitFixConfirmation` Server Actions. | VERIFIED LOCALLY |
| **Contractor Onboard** | `app/dashboard/contractor/onboarding/page.tsx` | Simulated license verification | Integrated with `upsertContractorProfile` saving to `contractor_profiles`. | VERIFIED LOCALLY |
| **Admin Home** | `app/admin/page.tsx` | Artificial civic SLA charts and fake user counts | Integrated with `getAdminMetrics()` querying `admin_get_metrics()` RPC. | VERIFIED LOCALLY |
| **Admin Users** | `app/admin/users/page.tsx` | Hardcoded demo user table | Integrated with `getAdminUsers()` with pagination and search. | VERIFIED LOCALLY |
| **Admin Grievances** | `app/admin/grievances/page.tsx` | Mock grievance administration | Integrated with `getAdminGrievances()`. | VERIFIED LOCALLY |
| **Admin Contractors** | `app/admin/contractors/page.tsx` | Mock approval toggles | Integrated with `approveContractor` and `rejectContractor` Server Actions. | VERIFIED LOCALLY |
| **Admin Profile** | `app/admin/profile/page.tsx` | Mock admin identity | Integrated with `getCurrentUser()` querying `public.users`. | VERIFIED LOCALLY |

---

## 3. Demo Authentication Quarantine & Hardening

To ensure automated E2E tests can validate complete municipal workflows without requiring paid SMS/SMTP gateways during continuous integration, demo authentication is quarantined according to strict security rules:

1. **Environment Gate:**
   ```typescript
   export function isDemoAuthAllowed(env = process.env): boolean {
     const deploymentEnv = getDeploymentEnvironment(env);
     // Production lockout is unconditional
     if (deploymentEnv === "production" || deploymentEnv === "unknown") {
       return false;
     }
     // Preview and Staging: Explicit opt-in required AND strong secret required
     if (deploymentEnv === "preview" || deploymentEnv === "staging") {
       const optIn = env.ENABLE_DEMO_AUTH === "true" || env.NEXT_PUBLIC_ENABLE_DEMO_AUTH === "true";
       if (!optIn) return false;
       return getDemoSecretKey(env) !== null;
     }
     if (deploymentEnv === "test" || deploymentEnv === "development") {
       if (env.ENABLE_DEMO_AUTH === "false") return false;
       return getDemoSecretKey(env) !== null;
     }
     return false;
   }
   ```
2. **No Service-Role Key Fallback (DEF-AUTH-01):**
   `getDemoSecretKey()` explicitly requires `DEMO_SESSION_SECRET`. If `DEMO_SESSION_SECRET` is unset, it never falls back to `SUPABASE_SERVICE_ROLE_KEY`.
3. **Limitation of In-Memory Revocation:**
   The `globalThis` in-memory session registry is explicitly documented as a process-local development and test tool. It is not used in production and does not provide distributed revocation across Vercel serverless function instances.
4. **No Error Swallowing (DEF-MUT-01):**
   Server Actions no longer bypass database errors under demo authentication. All mutations must succeed against real database constraints.

---

## 4. Reference Data Integrity & Setup States (DEF-REF-01)

1. **Authoritative Category Fetching:**
   `getCategoriesAndZones()` in `actions/grievances.ts` queries `public.categories` directly. If the table is unseeded or the query fails, it returns an empty array and logs a warning.
2. **No Fabricated Zones:**
   `CANONICAL_ZONES` was removed. In production, `public.zones` is empty until the municipality provisions official ward names (`architecture.md` §2.6).
3. **Honest Setup States in UI:**
   In `app/dashboard/citizen/grievances/new/page.tsx`:
   - If `zones.length === 0`: An informative amber alert is displayed: *"Municipal jurisdiction zones are currently being established by municipal administration. Grievance filing will be enabled as soon as official zones are active in the database."* The submit button is disabled.
   - If `categories.length === 0`: An informative amber alert is displayed: *"Municipal grievance categories are currently unavailable. Grievance filing will open as soon as official categories are active."* The submit button is disabled.

---

## 5. Verification Scorecard

| Verification Suite | Target | Result | Status |
| :--- | :--- | :--- | :--- |
| **AST Store Scan** | `Get-ChildItem -Path app -Recurse \| Select-String "useNagarSaathiStore"` | **0 Matches** | VERIFIED LOCALLY |
| **TypeScript Strict** | `npm run typecheck` (`tsc --noEmit`) | **PASS (Exit Code 0)** | VERIFIED LOCALLY |
| **Next.js Linter** | `npm run lint` (`next lint`) | **PASS (Exit Code 0, 6 img warnings)** | VERIFIED LOCALLY |
| **Production Build** | `npm run build` (`next build`) | **PASS (Exit Code 0, 31 routes compiled)** | VERIFIED LOCALLY |
| **Demo Hardening** | `node tests/security-demo-hardening.js` | **58 / 58 PASS** | VERIFIED LOCALLY |
| **Security Regression Audit** | `node tests/security-regression-audit.js` | **28 / 28 PASS** | VERIFIED LOCALLY |
| **Hosted Supabase Seed Status** | Query `categories` and `zones` on hosted project `qaapxtbrqdibtuceqphc` | **0 rows found** | BLOCKED (NEEDS SEEDING) |

**Conclusion:** The codebase has been thoroughly cleansed of prototype stores, fake fallbacks, and error-swallowing bypasses. Staging readiness requires executing reference seeds on the target database.
