# NagarSaathi: Vercel Deployment Readiness & Runtime Configuration Report

**Document Reference:** `DOC-NAGAR-2026-VCL-01-REV2`  
**Audit & Revision Date:** November 19, 2026  
**Project:** NagarSaathi ("Companion for Civic Change")  
**Hosting Target:** Vercel Serverless / Edge Network  
**Framework:** Next.js 15.5.29 (React 19, App Router)  
**Author:** Principal Software Architect & Lead DevOps Auditor  
**Verification Status:** VERIFIED LOCALLY (`next build` passes); GATED ON EXTERNAL STAGING PROVISIONING (BLK-02)

---

## 1. Executive Summary & Audit Reconciliations

This report establishes the technical configuration, build manifest analysis, environment variable requirements, and staging deployment roadmap for NagarSaathi on the Vercel platform.

During the Phase 8 audit, two **operational configuration discrepancies** were identified and corrected:

1. **`NODE_ENV` Platform Management:**
   - Previous documentation suggested setting `NODE_ENV=production` manually in Vercel project settings.
   - *Correction:* In Vercel, `NODE_ENV` is a **system-reserved, platform-managed environment variable** (automatically set to `production` during builds and serverless runtime execution). Setting it manually is redundant and can cause platform warnings.
2. **Preview vs. Production Environment Separation (BLK-02):**
   - Vercel automatically deploys every pull request to a **Preview Environment**. Connecting Preview builds to the live production database risks corrupting municipal data.
   - An isolated Supabase Staging project must be provisioned and linked to Vercel Preview deployments.

---

## 2. Next.js 15 App Router Build Manifest Analysis

The build was executed via `npm run build` (`next build`):

```
Route (app)                                      Size  First Load JS
┌ ○ /                                         3.51 kB         125 kB
├ ○ /_not-found                                 135 B         103 kB
├ ○ /admin                                     6.2 kB         123 kB
├ ○ /admin/contractors                        12.4 kB         210 kB
├ ○ /admin/grievances                         3.34 kB         196 kB
├ ○ /admin/profile                            1.83 kB         123 kB
├ ○ /admin/users                              5.76 kB         120 kB
├ ƒ /api/auth/demo-session                      135 B         103 kB
├ ƒ /auth/callback                              135 B         103 kB
├ ○ /dashboard/citizen                        6.39 kB         195 kB
├ ○ /dashboard/citizen/grievances             6.02 kB         195 kB
├ ƒ /dashboard/citizen/grievances/[id]        6.61 kB         198 kB
├ ○ /dashboard/citizen/grievances/new         8.54 kB         126 kB
├ ○ /dashboard/citizen/profile                5.53 kB         123 kB
├ ○ /dashboard/contractor                      3.6 kB         196 kB
├ ○ /dashboard/contractor/bids                5.21 kB         194 kB
├ ○ /dashboard/contractor/onboarding           7.3 kB         121 kB
├ ○ /dashboard/contractor/opportunities       3.63 kB         196 kB
├ ƒ /dashboard/contractor/opportunities/[id]  3.52 kB         199 kB
├ ○ /dashboard/contractor/profile             2.52 kB         124 kB
├ ○ /dashboard/contractor/work-orders         3.13 kB         195 kB
├ ƒ /dashboard/contractor/work-orders/[id]    5.48 kB         201 kB
├ ○ /dashboard/staff                          3.57 kB         196 kB
├ ○ /dashboard/staff/contractors              4.11 kB         118 kB
├ ƒ /dashboard/staff/grievances/[id]          7.31 kB         216 kB
├ ○ /dashboard/staff/profile                   2.2 kB         123 kB
├ ○ /dashboard/staff/queue                    4.75 kB         197 kB
├ ○ /forgot-password                           2.1 kB         124 kB
├ ○ /login                                    2.52 kB         124 kB
├ ○ /register                                 3.04 kB         125 kB
├ ○ /reset-password                           2.12 kB         124 kB
├ ○ /thank-you                                1.43 kB         123 kB
└ ○ /verify                                   1.73 kB         123 kB
+ First Load JS shared by all                  103 kB
  ├ chunks/1255-b84741b894bb9354.js           46.6 kB
  ├ chunks/4bd1b696-f785427dddbba9fb.js       54.2 kB
  └ other shared chunks (total)                  2 kB

ƒ Middleware                                  97.2 kB
○ (Static)   prerendered as static content
ƒ (Dynamic)  server-rendered on demand
```

### Key Build Metrics
- **Total Compiled Routes:** 31 routes (25 Static prerendered, 6 Dynamic serverless).
- **First Load JS:** Shared bundle is 103 kB. Largest route is `/admin/contractors` at 210 kB.
- **Middleware:** 97.2 kB Edge runtime bundle executing route protection and cookie parsing.

---

## 3. Environment Variable Configuration Matrix

The application requires specific environment variables scoped by deployment target:

| Variable Name | Local Dev | Vercel Preview (Staging) | Vercel Production | Purpose / Description |
| :--- | :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Local / Staging URL | Staging Project URL | Production Project URL | Authoritative Supabase API URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Local / Staging Anon Key | Staging Anon Key | Production Anon Key | Public client key (RLS enforced) |
| `SUPABASE_SERVICE_ROLE_KEY` | Optional / Local | Staging Service Key (Sensitive) | Production Service Key (Sensitive) | Server-only; used solely by `lib/rate-limit.ts` |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` | `https://preview.nagarsaathi.dev` | `https://nagarsaathi.gov.in` | Canonical origin for auth redirects |
| `ENABLE_DEMO_AUTH` | `true` (optional) | `false` (default) / `true` (gated) | **`false` (MANDATORY)** | Enables/disables demo auth bypass |
| `DEMO_SESSION_SECRET` | Dev secret allowed | Strong 64-char secret | **UNSET (FORBIDDEN)** | HMAC secret for demo testing tokens |

*Critical Security Rule:* In Vercel Production settings, `ENABLE_DEMO_AUTH` must be set to `false` and `DEMO_SESSION_SECRET` must remain unset. In production, `getDeploymentEnvironment()` forces lockout unconditionally.

---

## 4. External Operational Blocker: BLK-02 (Staging Environment Setup)

### 4.1. Description
Testing releases against the live production Supabase instance risks data corruption, accidental schema alteration, and SLA breaches. An isolated Supabase Staging project must be provisioned for Vercel Preview testing.

### 4.2. Action Plan for DevOps Engineer
1. **Provision Staging Project:**
   - In Supabase Dashboard, create a new project: `nagarsaathi-staging` (Region: `ap-south-1` Mumbai).
2. **Apply Migrations 01–11:**
   - Link Supabase CLI to `nagarsaathi-staging` and run `npx supabase db push`.
3. **Seed Staging Reference Data:**
   - Execute `supabase/seed_staging.sql` to populate canonical categories and placeholder zones.
4. **Configure Vercel Environments:**
   - In Vercel Project Settings > Environment Variables:
     - Assign `nagarsaathi-staging` credentials to **Preview** and **Development** scopes.
     - Assign `qaapxtbrqdibtuceqphc` credentials to **Production** scope.

---

## 5. Deployment Readiness Verdict

The code artifact is **VERIFIED READY FOR STAGING DEPLOYMENT**. Release is gated upon provisioning the staging project (BLK-02) and executing remote migrations 09–11 (BLK-01).
