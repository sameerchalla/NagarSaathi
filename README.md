# NagarSaathi ("Companion for Civic Change")

[![Next.js 15](https://img.shields.io/badge/Next.js-15.5-black?logo=next.js)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19.3-blue?logo=react)](https://react.dev/)
[![TypeScript Strict](https://img.shields.io/badge/TypeScript-5.7%20Strict-blue?logo=typescript)](https://www.typescriptlang.org/)
[![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-336791?logo=postgresql)](https://www.postgresql.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Auth%20%7C%20Storage%20%7C%20Realtime-3ecf8e?logo=supabase)](https://supabase.com/)
[![Playwright](https://img.shields.io/badge/Playwright-E2E%20Automated-2ea44f?logo=playwright)](https://playwright.dev/)
[![WCAG 2.1 AA](https://img.shields.io/badge/Accessibility-WCAG%202.1%20AA-emerald)](https://www.w3.org/WAI/WCAG21/quickref/)

---

## A. Project Overview

**NagarSaathi** ("Companion for Civic Change") is a single-municipality civic grievance redressal and contractor dispatch web application. It modernizes municipal public works by providing an auditable, accountable, and tamper-resistant redressal platform.

### Core Problems Solved
1. **Unaccountable Civic Defect Reporting:** Citizens often report civic defects (potholes, water leaks, broken streetlights) into bureaucratic black holes without tracking or proof of resolution.
2. **Arbitrary Contractor Dispatch:** Municipal work orders are historically awarded opaquely without workload balancing or verifiable trade credentials.
3. **Ghost Resolutions:** Work orders are marked complete on paper without photographic before-and-after proof.
4. **SLA Neglect:** High-danger public defects languish without automated SLA timers or escalation visibility.

### User Roles & Core Capabilities
- **Citizen:** Submits geolocated civic grievances with required photographic proof (1–5 photos); tracks ticket progression through a 5-state lifecycle timeline; inspects contractor Before & After fix proof upon resolution.
- **Municipal Staff:** Manages the live triage queue; sets incident priorities (Low, Medium, High, Critical) against strict SLA clocks; reviews top-5 algorithmic contractor suggestions (matched by trade and preferred service zone); atomically awards work orders to bidding contractors.
- **Contractor:** Submits trade license credentials for administrative vetting; browses matching triaged opportunities; submits scoped execution proposals; marks "Start Work" upon on-site mobilization; uploads required Before & After photographic evidence with closing notes to request resolution.
- **Municipal Administrator:** Oversees contractor onboarding (Approve or Reject with mandatory audit reason); monitors platform observability metrics (OBJ-1 < 72h average resolution time, OBJ-2 > 80% weekly contractor response rate); supervises city-wide grievances and user directory.

### The 5-State Lifecycle Progression
$$\mathbf{filed} \longrightarrow \mathbf{triaged} \longrightarrow \mathbf{assigned} \longrightarrow \mathbf{in\_progress} \longrightarrow \mathbf{resolved}$$

---

## B. Technology Stack

- **Framework:** Next.js 15.5.29 (App Router, Server Actions, Route Handlers)
- **UI Library:** React 19.3.0
- **Language:** TypeScript 5.7.3 (Strict Mode, zero implicit `any`)
- **Styling:** Tailwind CSS 3.4.17 with CSS variables and Tailwind Animate
- **UI Primitives:** Radix UI (`@radix-ui/react-dialog`, `@radix-ui/react-tabs`)
- **Icons:** Lucide React 0.475.0
- **Database & Auth:** PostgreSQL 17 via Supabase Cloud (`@supabase/ssr` 0.5.2, `@supabase/supabase-js` 2.48.1)
- **Local Embedded DB Testing:** `@electric-sql/pglite` 0.2.17 (Postgres 17 WASM engine)
- **Browser Automation & E2E:** `@playwright/test` 1.65.1 (Chromium headless & headed)
- **Client State & Demo Mode:** Zustand 5.0.3

---

## C. Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           Client Browser                                │
│  - Citizen Portal (/dashboard/citizen/*)                                │
│  - Staff Command Center (/dashboard/staff/*)                            │
│  - Contractor Hub (/dashboard/contractor/*)                             │
│  - Admin Center (/admin/*)                                              │
│  - Public Auth & Info (/, /login, /register, /forgot-password)          │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                        Next.js 15 Application                           │
│  - middleware.ts: Supabase SSR session token refresh & role boundary    │
│  - AppShell: Role-scoped UI navigation & interactive demo switcher      │
│  - Server Actions (/actions/*.ts):                                      │
│      * auth.ts: signIn, signUp, signOut                                 │
│      * grievances.ts: fileGrievance, triageGrievance, uploadReservation │
│      * bids.ts: submitBid, awardBid                                     │
│      * contractors.ts: upsertProfile, startWork, submitFixConfirmation  │
│      * admin.ts: approveContractor, rejectContractor, getMetrics        │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                          Supabase Backend                               │
│  - Supabase Auth: Secure email/password authentication                  │
│  - PostgreSQL 17 Database:                                              │
│      * 10 Core Tables + 11 Migrations                                   │
│      * Row Level Security (RLS) on all tables                           │
│      * Trusted role resolution via public.users (never user_metadata)   │
│      * Atomic state machine & status history trigger                    │
│      * Field immutability trigger for audit security                    │
│  - Supabase Storage: Private buckets for intake & fix evidence          │
│  - Supabase Realtime: Postgres change replication for queue counters    │
└─────────────────────────────────────────────────────────────────────────┘
```

1. **Authentication & Trusted Role Resolution:** All authorization decisions query the authoritative `public.users` table. User client metadata (`auth.jwt().user_metadata.role`) is explicitly distrusted for authorization to prevent privilege escalation.
2. **Server Actions:** All mutations occur through Next.js Server Actions with strict input validation, transaction isolation, and user verification.
3. **Database State Machine:** Transition legitimacy is enforced at the database layer via PostgreSQL triggers. Invalid status jumps (e.g., jumping from `filed` directly to `resolved`) are rejected by database constraints.
4. **Audit Trail:** Every status change writes an immutable audit record to `status_history` via a single authoritative database trigger (`trg_grievance_status_audit`).

---

## D. Project Structure

```
NagarSaathi/
├── actions/                         # Next.js 15 Server Actions
│   ├── admin.ts                     # Admin metrics & contractor vetting
│   ├── auth.ts                      # Supabase Auth sign-in & registration
│   ├── bids.ts                      # Competitive bids & atomic award
│   ├── contractors.ts               # Contractor onboarding & fix submission
│   └── grievances.ts                # Grievance intake & staff triage
├── app/                             # Next.js App Router (30 active routes)
│   ├── (auth)/                      # Public authentication route group
│   │   ├── forgot-password/
│   │   ├── login/
│   │   ├── register/
│   │   ├── reset-password/
│   │   ├── thank-you/
│   │   └── verify/
│   ├── admin/                       # Municipal Admin portal
│   │   ├── contractors/             # Contractor verification queue
│   │   ├── grievances/              # Supervisory grievance audit ledger
│   │   ├── profile/                 # Administrator profile
│   │   ├── users/                   # User governance directory
│   │   └── page.tsx                 # System observability dashboard
│   ├── dashboard/                   # Authenticated role dashboards
│   │   ├── citizen/                 # Citizen experience (filing, tracking)
│   │   ├── contractor/              # Contractor experience (bids, orders)
│   │   └── staff/                   # Municipal staff experience (triage)
│   ├── 404.tsx                      # Unified not-found boundary
│   ├── layout.tsx                   # Root HTML layout & fonts
│   └── page.tsx                     # Landing page
├── components/                      # UI Components
│   ├── forms/                       # Form controls (ImageDropzone, CategorySelect, ZoneAutocomplete)
│   ├── grievances/                  # Domain components (StatusBadge, PriorityChip, PhotoGrid, Timeline)
│   ├── layout/                      # AppShell, PublicShell, DemoRoleSwitcher
│   ├── shared/                      # ConfirmDialog, EmptyState, Skeleton
│   ├── sla/                         # SlaCountdown, SlaUrgencyIndicator
│   └── ui/                          # Radix-derived UI primitives (Button, Card, Input, Tabs)
├── docs/                            # 9 Canonical Project Documents (Source of Truth)
│   ├── PRD.md                       # Product Requirements Document
│   ├── UX-Design-Brief.md           # UX Design Brief
│   ├── architecture.md              # System Architecture Specification
│   ├── components.md                # Component Specifications
│   ├── design-system.md             # Design System & Token Specs
│   ├── design.md                    # Core Design Decisions
│   ├── phases.md                    # Project Roadmap & Implementation Phases
│   ├── screen-specs.md              # Screen-by-Screen Specifications
│   └── userflow.md                  # User Flow Specifications
├── lib/                             # Utility & Domain Libraries
│   ├── mock/                        # Local demo store & realistic seed data
│   ├── supabase/                    # Supabase browser, server, & middleware clients
│   ├── match.ts                     # Top-5 contractor auto-suggestion algorithm
│   ├── sla.ts                       # SLA target calculations & countdown helpers
│   ├── state-machine.ts             # 5-state transition validation
│   └── utils.ts                     # Classnames (cn) & date formatters
├── supabase/                        # Database Migrations
│   └── migrations/                  # 11 Forward-Only Migrations (01 to 11)
├── tests/                           # Verification Suites
│   ├── e2e/                         # 8 Playwright E2E Test Specifications (53 tests)
│   └── validate-master-security.js  # PGlite WASM Postgres 17 security test runner (18 scenarios)
├── middleware.ts                    # Next.js Edge Session & Route Protection Middleware
├── playwright.config.ts             # Playwright multi-device configuration
└── package.json                     # Project manifest and scripts
```

---

## E. Prerequisites

- **Node.js:** `v20.x` or `v22.x` (LTS recommended; tested on `v20` and `v26`)
- **npm:** `v10.x` or `v11.x`
- **Supported Browsers for Testing:** Chromium (installed automatically by Playwright)

---

## F. Installation

```bash
# Clone the repository
git clone <repository-url>
cd NagarSaathi

# Install all dependencies (exact versions from package-lock.json)
npm ci
```

---

## G. Environment Configuration

Create a `.env.local` file in the project root based on the following template.

> [!IMPORTANT]
> Never commit actual credentials or service-role keys to source control. Only variables prefixed with `NEXT_PUBLIC_` are bundled into browser code.

```env
# =============================================================================
# NagarSaathi Environment Configuration
# =============================================================================

# Public Supabase Connection (Safe for browser exposure)
NEXT_PUBLIC_SUPABASE_URL=https://<your-project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_<your-anon-key>

# Prototype & Preview Mode (Allows local demo role switching without live Auth)
NEXT_PUBLIC_ENABLE_DEMO_MODE=true

# Server-Only Credentials (NEVER expose to browser client code)
# SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOi...
```

---

## H. Running Locally

### Development Server
```bash
npm run dev
# Open http://localhost:3000 in your browser
```

### Type Checking
```bash
npm run typecheck
# Runs tsc --noEmit (Strict TypeScript check)
```

### Linting
```bash
npm run lint
# Runs next lint with ESLint 8.57.1 configuration
```

### Production Build & Execution
```bash
npm run build
npm run start
# Starts optimized production build on http://localhost:3000
```

### Database Security Suite (PostgreSQL 17 WASM)
```bash
npm run test:security
# Executes 18/18 security, RLS, and immutability scenarios in local PGlite
```

### Playwright End-to-End Suite
```bash
npm run test:e2e
# Runs all 53 browser tests across Desktop, Mobile, and Tablet Chrome
```

---

## I. Database Setup & Migrations

The database architecture consists of 11 sequential, forward-only migrations located in `supabase/migrations/`:

| Migration | Purpose | Description |
|---|---|---|
| `01_initial_schema.sql` | Core schema | Creates `users`, `categories`, `zones`, `grievances`, `contractor_profiles` |
| `02_contractor_bids.sql` | Bidding table | Creates `contractor_bids` and status constraints |
| `03_status_history.sql` | Audit trail | Creates `status_history` tracking table |
| `04_login_attempts.sql` | Brute force defense | Creates `login_attempts` audit table |
| `05_grievance_evidence.sql` | Storage reservations | Creates `grievance_upload_reservations` and `grievance_evidence` |
| `06_auth_triggers.sql` | Auth replication | Synchronizes `auth.users` to `public.users` |
| `07_indexes.sql` | Performance | Adds composite B-Tree indexes for queue filters and SLA queries |
| `08_rls_policies.sql` | Row Level Security | Enforces role isolation for citizen, staff, contractor, admin |
| `09_fix_contractor_rls.sql` | Contractor RLS | Allows contractors to view assigned grievances |
| `10_enforce_grievance_immutability.sql` | Field immutability | Prevents mutation of citizen ID, created timestamp, or photos |
| `11_fix_status_history_trigger.sql` | Authoritative audit writer | Single authoritative trigger on `grievances` for history logging |

### Safety Notice: Environments
- **Local Testing:** All migrations 01–11 are verified using `@electric-sql/pglite` (Postgres 17 WASM). Run `npm run test:security` to execute the full schema locally.
- **Production (`qaapxtbrqdibtuceqphc`):** Production is strictly **READ-ONLY**. Never run manual migrations, seed scripts, or SQL mutations against the production database without explicit administrative authorization.

---

## J. Testing Architecture

### 1. Database Security & State Machine Testing (`tests/validate-master-security.js`)
Uses an in-memory PostgreSQL 17 WASM engine (PGlite) to apply all 11 migrations and validate 18 security invariants:
- Unauthenticated reads on all tables blocked by RLS.
- Citizen cross-user grievance isolation verified.
- Immutable fields (`citizen_id`, `created_at`, `photos_url`) protected against updates.
- Illegal status transitions (e.g. `filed` $\to$ `resolved`) blocked.
- Contractor competitive bid secrecy enforced.
- Single authoritative trigger audit recording verified.

### 2. Browser End-to-End Testing (`tests/e2e/*.spec.ts`)
Operates real Chromium browser instances against the running application:
- `01-public-and-auth.spec.ts` (9 tests): Public pages, auth validation, 404 boundary, live Supabase Auth response.
- `02-citizen-journey.spec.ts` (5 tests): Grievance filing, dropzone upload, 5-state timeline, status filters, profile.
- `03-contractor-journey.spec.ts` (6 tests): Credentials onboarding, opportunities feed, competitive bids, work orders, fix upload.
- `04-staff-journey.spec.ts` (5 tests): Operations command desk, triage queue, multi-variable filters, SLA countdown, top-5 suggestions.
- `05-admin-journey.spec.ts` (5 tests): Observability metrics, contractor approve/reject dialogs with mandatory reason, user governance.
- `06-cross-role-workflow.spec.ts` (1 test): Complete 6-stage lifecycle progression simulation across all roles.
- `07-role-security-and-boundaries.spec.ts` (4 tests): Unauthenticated redirects to `/login`, role isolation, citizen privacy.
- `08-responsive-and-accessibility.spec.ts` (18 tests): Zero horizontal overflow at 360px, 390px, 768px, 1024px, 1440px; H1 landmarks; skip link; 44px mobile touch targets.

---

## K. Security Architecture

1. **Trusted Role Resolution:** Role lookup is performed server-side by querying `public.users` using the authenticated `user.id`. The user's JWT metadata (`auth.jwt().user_metadata`) is strictly ignored for authorization.
2. **Row Level Security (RLS):** Every database table has `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` applied. Table owners cannot bypass RLS.
3. **Private Storage:** Photographic evidence is stored in private Supabase Storage buckets. Direct public read access is disabled; images are rendered via signed URLs or client-verified paths.
4. **Audit Immutability:** Once filed, the original grievance description and photographic evidence cannot be mutated or deleted by any user or contractor.
5. **No 403 Information Leaks:** Unauthenticated or unauthorized ticket lookups return uniform 404 responses or redirect to the user's own dashboard without leaking whether a record ID exists.

---

## L. Current Limitations & Technical Debt

1. **Client Mock Store in Dashboard Views (`lib/mock/store.ts`):** While backend Server Actions (`actions/*.ts`) are fully implemented and type-safe, 25 client component pages in `app/dashboard/*` and `app/admin/*` still use Zustand (`useNagarSaathiStore`) for local prototype preview with hybrid Server Action invocations. Full migration to React Query / Server Components data hooks is scheduled for Phase 2.
2. **Cloud Staging Environment:** Production Supabase (`qaapxtbrqdibtuceqphc`) is strictly read-only and migrations 09–11 exist as forward-only scripts verified locally in PGlite. Cloud integration tests against a live mutable staging project require provisioning a dedicated staging project (`BLK-01`).
3. **Image Optimization Warnings:** Several components (`ImageDropzone`, `PhotoGrid`, `PhotoLightbox`) use standard `<img>` tags for local blob preview compatibility rather than `next/image`.
