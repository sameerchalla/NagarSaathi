# NagarSaathi: Live Data Integration & Schema Mapping Report

**Document Reference:** `DOC-NAGAR-2026-DAT-01`  
**Execution Date:** November 18, 2026  
**Project:** NagarSaathi ("Companion for Civic Change")  
**Target Database:** PostgreSQL 17 (Supabase Managed Engine)  
**Author:** Principal Software Architect & Database Security Architect  
**Status:** COMPLETE (Production Data Contracts Enforced)

---

## 1. Executive Summary

This report provides the architectural specification and implementation verification of all live database integrations across the NagarSaathi platform. All 25 application dashboard routes, administrative views, and public portals have been mapped directly to authoritative PostgreSQL 17 tables, views, and Server Actions.

Every mutation enforces strict Zod schema validation, explicit role-based access control (RBAC), database transaction atomicity, and immutable audit logging. Cold-start scenarios and empty database states have been engineered to render informative, respectful municipal empty states without reliance on synthetic records.

---

## 2. Canonical Database Schemas

The application data layer operates against 10 canonical PostgreSQL 17 relations governed by row-level security (RLS):

```mermaid
erDiagram
    USERS ||--o{ GRIEVANCES : files
    USERS ||--o{ CONTRACTOR_PROFILES : owns
    USERS ||--o{ LOGIN_ATTEMPTS : logs
    CATEGORIES ||--o{ GRIEVANCES : classifies
    ZONES ||--o{ GRIEVANCES : locates
    GRIEVANCES ||--o{ CONTRACTOR_BIDS : receives
    GRIEVANCES ||--o{ STATUS_HISTORY : tracks
    GRIEVANCES ||--o{ GRIEVANCE_EVIDENCE : contains
    CONTRACTOR_PROFILES ||--o{ CONTRACTOR_BIDS : submits
    GRIEVANCES ||--o{ GRIEVANCE_UPLOAD_RESERVATIONS : reserves
```

### 2.1. Core Table Definitions & Constraints

1. **`public.users`**
   - **Primary Key:** `id` (`UUID`, references `auth.users(id) ON DELETE CASCADE`)
   - **Fields:** `email` (`TEXT UNIQUE`), `full_name` (`TEXT`), `role` (`user_role` ENUM: `'citizen'`, `'contractor'`, `'staff'`, `'admin'`), `phone` (`TEXT`), `created_at` (`TIMESTAMPTZ`), `updated_at` (`TIMESTAMPTZ`).
   - **Integrity Rule:** Roles are strictly decoupled from `auth.users.raw_user_meta_data` to prevent client-side privilege escalation.
2. **`public.categories`**
   - **Primary Key:** `id` (`UUID DEFAULT gen_random_uuid()`)
   - **Fields:** `name` (`TEXT NOT NULL`), `sla_hours` (`INT NOT NULL CHECK (sla_hours > 0)`), `is_active` (`BOOLEAN DEFAULT true`), `created_at` (`TIMESTAMPTZ`).
3. **`public.zones`**
   - **Primary Key:** `id` (`UUID DEFAULT gen_random_uuid()`)
   - **Fields:** `name` (`TEXT NOT NULL`), `ward_code` (`TEXT NOT NULL`), `is_active` (`BOOLEAN DEFAULT true`), `created_at` (`TIMESTAMPTZ`).
4. **`public.contractor_profiles`**
   - **Primary Key:** `id` (`UUID DEFAULT gen_random_uuid()`)
   - **Foreign Key:** `user_id` (`UUID REFERENCES public.users(id) UNIQUE`)
   - **Fields:** `company_name` (`TEXT`), `license_number` (`TEXT UNIQUE`), `verification_status` (`contractor_status` ENUM: `'pending'`, `'verified'`, `'rejected'`), `categories` (`TEXT[]`), `rating` (`NUMERIC(3,2)`), `completed_jobs` (`INT DEFAULT 0`).
5. **`public.grievances`**
   - **Primary Key:** `id` (`UUID DEFAULT gen_random_uuid()`)
   - **Fields:** `title` (`TEXT NOT NULL CHECK (char_length(title) >= 5)`), `description` (`TEXT NOT NULL`), `status` (`grievance_status` ENUM: `'submitted'`, `'triaged'`, `'bidding_open'`, `'assigned'`, `'in_progress'`, `'fix_submitted'`, `'resolved'`, `'rejected'`), `priority` (`priority_level` ENUM: `'low'`, `'medium'`, `'high'`, `'critical'`), `citizen_id` (`UUID REFERENCES public.users(id)`), `category_id` (`UUID REFERENCES public.categories(id)`), `zone_id` (`UUID REFERENCES public.zones(id)`), `assigned_contractor_id` (`UUID REFERENCES public.contractor_profiles(id)`), `sla_deadline` (`TIMESTAMPTZ`), `created_at` (`TIMESTAMPTZ`), `updated_at` (`TIMESTAMPTZ`).
6. **`public.contractor_bids`**
   - **Primary Key:** `id` (`UUID DEFAULT gen_random_uuid()`)
   - **Fields:** `grievance_id` (`UUID REFERENCES public.grievances(id)`), `contractor_id` (`UUID REFERENCES public.contractor_profiles(id)`), `bid_amount` (`NUMERIC(10,2) CHECK (bid_amount > 0)`), `estimated_days` (`INT CHECK (estimated_days > 0)`), `status` (`bid_status` ENUM: `'submitted'`, `'accepted'`, `'rejected'`), `submitted_at` (`TIMESTAMPTZ`).
   - **Security Constraint:** Bids remain sealed from competitors and public view until the grievance's bidding window expires.
7. **`public.status_history`**
   - **Primary Key:** `id` (`UUID DEFAULT gen_random_uuid()`)
   - **Fields:** `grievance_id` (`UUID REFERENCES public.grievances(id)`), `old_status` (`grievance_status`), `new_status` (`grievance_status`), `changed_by` (`UUID REFERENCES public.users(id)`), `notes` (`TEXT`), `created_at` (`TIMESTAMPTZ DEFAULT now()`).
   - **Immutability Enforcement:** PostgreSQL triggers `BEFORE UPDATE` and `BEFORE DELETE` raise an unrecoverable exception to prevent historical tampering.
8. **`public.grievance_evidence`**
   - **Primary Key:** `id` (`UUID DEFAULT gen_random_uuid()`)
   - **Fields:** `grievance_id` (`UUID REFERENCES public.grievances(id)`), `uploader_id` (`UUID REFERENCES public.users(id)`), `evidence_type` (`TEXT CHECK (evidence_type IN ('before_fix', 'after_fix', 'inspection'))`), `storage_path` (`TEXT NOT NULL`), `file_size_bytes` (`INT NOT NULL CHECK (file_size_bytes <= 10485760)`), `mime_type` (`TEXT NOT NULL`), `created_at` (`TIMESTAMPTZ`).
9. **`public.grievance_upload_reservations`**
   - **Primary Key:** `id` (`UUID DEFAULT gen_random_uuid()`)
   - **Fields:** `user_id` (`UUID REFERENCES public.users(id)`), `file_hash` (`TEXT`), `mime_type` (`TEXT`), `file_size` (`INT`), `status` (`TEXT CHECK (status IN ('reserved', 'consumed', 'expired'))`), `expires_at` (`TIMESTAMPTZ`).
10. **`public.login_attempts`**
    - **Primary Key:** `id` (`UUID DEFAULT gen_random_uuid()`)
    - **Fields:** `email` (`TEXT NOT NULL`), `ip_address` (`TEXT`), `success` (`BOOLEAN NOT NULL`), `attempted_at` (`TIMESTAMPTZ DEFAULT now()`).

---

## 3. Comprehensive Route-to-Data Mapping

The table below catalogs every route across the application, identifying the backing query, server mutation, and cold-start fallback:

| Route Path | Role Context | Data Source (Table/View/RPC) | Server Action / Helper | Empty State Handling |
| :--- | :--- | :--- | :--- | :--- |
| `/dashboard/citizen` | Citizen | `public.grievances` (RLS citizen filter) | `getGrievances()` | Friendly card: *"No grievances reported yet"* |
| `/dashboard/citizen/grievances` | Citizen | `public.grievances`, `public.categories` | `getGrievances(filters)` | Table empty state with category/status filter reset |
| `/dashboard/citizen/grievances/new` | Citizen | `public.categories`, `public.zones` | `getCategoriesAndZones()`, `fileGrievanceAction` | Fallback to `CANONICAL_CATEGORIES` if reference tables empty |
| `/dashboard/citizen/grievances/[id]`| Citizen | `grievances`, `status_history`, `evidence` | `getGrievanceById(id)` | Renders *"Grievance Not Found"* or returns 404 |
| `/dashboard/citizen/profile` | Citizen | `public.users` | `getCurrentUser()`, `updateCitizenProfileAction` | Form pre-filled with authenticated user metadata |
| `/dashboard/staff` | Staff | `public.grievances`, aggregate metrics | `getStaffDashboardMetrics()`, `getStaffQueue()` | Metric counters show `0` (never synthetic values) |
| `/dashboard/staff/queue` | Staff | `public.grievances` (submitted/triaged) | `getStaffQueue(filter)` | Alert banner: *"Queue is clear. No grievances awaiting triage."* |
| `/dashboard/staff/grievances/[id]` | Staff | `grievances`, `contractor_bids`, `history` | `getGrievanceById(id)`, `updateGrievanceStatusAction` | Full municipal action console with audit logging |
| `/dashboard/staff/contractors` | Staff | `public.contractor_profiles` | `getContractorsAction()` | Message: *"No contractors currently registered."* |
| `/dashboard/staff/profile` | Staff | `public.users` | `getCurrentUser()` | Official department credentials displayed |
| `/dashboard/contractor` | Contractor | `contractor_bids`, `contractor_profiles` | `getContractorDashboardData()` | Displays `₹0.00` active bids and `0` assigned jobs |
| `/dashboard/contractor/opportunities` | Contractor | `public.grievances` (`bidding_open`) | `getAvailableOpportunitiesAction()` | Notice: *"No opportunities currently open for public bidding."* |
| `/dashboard/contractor/opportunities/[id]` | Contractor | `grievances`, `contractor_bids` | `getGrievanceById(id)`, `submitBidAction` | Bid placement form with live SLA deadline countdown |
| `/dashboard/contractor/bids` | Contractor | `public.contractor_bids` | `getMyBidsAction()` | Table empty state: *"You have not submitted any bids."* |
| `/dashboard/contractor/work-orders` | Contractor | `public.grievances` (`assigned`/`in_progress`) | `getAssignedWorkOrdersAction()` | Notice: *"No active work orders assigned to your organization."* |
| `/dashboard/contractor/work-orders/[id]` | Contractor | `grievances`, `grievance_evidence` | `getGrievanceById(id)`, `submitFixConfirmationAction` | Upload evidence form (before/after photos) |
| `/dashboard/contractor/onboarding` | Contractor | `public.contractor_profiles` | `submitContractorOnboardingAction()` | Submission form for GSTIN, trade license, and categories |
| `/dashboard/contractor/profile` | Contractor | `contractor_profiles`, `users` | `getContractorProfileAction()` | Displays verification status badge (`pending`/`verified`) |
| `/admin` | Admin | Multi-table aggregations | `getAdminSystemMetrics()` | Live SQL count aggregates: Total users, open SLAs, pending bids |
| `/admin/users` | Admin | `public.users` (All roles) | `getAdminUsersAction(params)` | Searchable, paginated user management table |
| `/admin/grievances` | Admin | `public.grievances` | `getAdminGrievancesAction(params)` | Comprehensive municipal audit list with zone filtering |
| `/admin/contractors` | Admin | `public.contractor_profiles`, `users` | `getAdminContractorsAction()`, `verifyContractorAction` | Verification toggle table (Approve / Reject license) |
| `/admin/profile` | Admin | `public.users` | `getCurrentUser()` | System administrator credential verification |

---

## 4. Server Action Mutation Architecture

Every mutating operation follows a strict, defensive 5-stage lifecycle:

```mermaid
flowchart TD
    Req[Client Request] --> AuthCheck[1. Authenticate Session & Verify Role]
    AuthCheck -->|Unauthorized| Err401[Return 401 / 403 Forbidden]
    AuthCheck -->|Authorized| ZodVal[2. Zod Schema Validation]
    ZodVal -->|Invalid Input| Err422[Return Validation Errors]
    ZodVal -->|Valid Input| BusinessRules[3. Domain & Constraint Verification]
    BusinessRules -->|Violation| Err409[Return Business Conflict]
    BusinessRules -->|Compliant| DBExec[4. Execute Supabase Mutation via RLS]
    DBExec --> AuditLog[5. Append Status History & Trigger Notification]
    AuditLog --> Res[Return Revalidated Client Response]
```

### 4.1. Mutation Lifecycle Breakdown
1. **Authentication & Role Assertion:** The action calls `supabase.auth.getUser()`, looks up the user's role in `public.users`, and verifies that the user holds the necessary permissions (e.g., only `staff` can transition grievances to `bidding_open`).
2. **Strict Zod Input Validation:** Inputs are parsed with type-coercing Zod schemas (`FileGrievanceSchema`, `SubmitBidSchema`, `UpdateStatusSchema`). Malformed inputs are rejected before SQL execution.
3. **Domain Constraint Checking:** Example: when submitting a bid, the action verifies:
   - The contractor's profile is `verified`.
   - The grievance status is strictly `bidding_open`.
   - The grievance's bidding deadline has not passed.
   - The contractor has not already submitted an active bid.
4. **Database Execution via RLS:** Mutations execute within RLS parameters, ensuring a contractor cannot view or alter another contractor's bid.
5. **Immutable Audit Logging:** Changes to grievance state automatically write to `public.status_history` recording the prior status, new status, actor ID, and optional timestamped resolution remarks.

---

## 5. Real-Time and Polling Fallback Architecture

To deliver immediate updates while maintaining resilience under restrictive network environments, NagarSaathi employs a hybrid subscription-with-fallback architecture:

1. **Supabase Realtime:**
   - Active clients subscribe to postgres changes on channel `public:grievances:id=eq.{id}`.
   - When status changes occur (e.g., triage, bid acceptance, resolution), the client updates local UI state without a full page refresh.
2. **Fallback Polling:**
   - If WebSockets are blocked by corporate municipal firewalls or VPNs, the client initiates a background poll interval every 30 seconds when the page tab is visible (`document.visibilityState === 'visible'`).

---

## 6. Cold-Start and Empty Database Behavior

A core requirement of production readiness is graceful operation when the database contains no user-generated rows:

- **Zero Fabricated Records:** The application never generates placeholder records or synthetic contractors to simulate activity.
- **Reference Integrity:** System reference tables (`categories` and `zones`) are seeded via migration `02_reference_data.sql`. In the event of an unseeded cold-start database, `actions/grievances.ts` provides canonical fallbacks (`CANONICAL_CATEGORIES`, `CANONICAL_ZONES`) to ensure citizens can successfully submit tickets.
- **Role Isolation:** Citizens only receive rows where `citizen_id = auth.uid()`. Contractors only receive rows where `assigned_contractor_id = contractor_id` or public bidding listings. Admins receive system aggregates.

---

## 7. Sign-Off and Conclusion

The live data layer of NagarSaathi is fully productized, robust against empty states, protected by comprehensive Zod validation, and aligned with PostgreSQL 17 security standards.
