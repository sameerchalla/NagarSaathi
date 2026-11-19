# NagarSaathi: Live Data Integration & Schema Mapping Report

**Document Reference:** `DOC-NAGAR-2026-DAT-01-REV2`  
**Audit & Revision Date:** November 19, 2026  
**Project:** NagarSaathi ("Companion for Civic Change")  
**Target Engine:** PostgreSQL 17 (Supabase Managed Architecture)  
**Author:** Lead Database Security Architect & Independent Release Auditor  
**Verification Status:** VERIFIED AGAINST LOCAL DATABASE TESTS; NOT VERIFIED AGAINST HOSTED SUPABASE  
**Operational Status:** BLOCKED (Hosted Supabase tables unseeded; categories = 0, zones = 0)

---

## 1. Executive Summary & Audit Reconciliations

This report specifies the authoritative database architecture and live data integration across the NagarSaathi platform.

During the Phase 2 and Phase 4 independent audits, significant **discrepancies between the previous report and the actual database schema** were identified and corrected:

1. **Schema Vocabulary Reconciliation:**
   - Previous reports documented fictitious enum values (`bidding_open`, `fix_submitted`, `rejected`) and non-existent columns (`company_name`, `rating`, `completed_jobs`, `bid_amount`, `estimated_days`, `ward_code`, `sla_deadline`).
   - The authoritative schema defines the canonical 5-state forward-only grievance lifecycle: `filed -> triaged -> assigned -> in_progress -> resolved` (`architecture.md` §2.1, `20261117000001_extensions_and_enums.sql`).
2. **Storage Architecture Reconciliation:**
   - Previous reports referenced a fictitious bucket named `grievance-evidence` with a 10MB limit.
   - The authoritative architecture establishes two private buckets (`grievance-photos` and `fix-photos`), each with a 5MB per-object limit (`architecture.md` §3.1, `20261117000007_storage_buckets.sql`).
   - `public.grievance_evidence` is a PostgreSQL relational table, NOT a storage bucket.
3. **Hosted Supabase Seed Reality:**
   - Live inspection of hosted Supabase project `qaapxtbrqdibtuceqphc` revealed that `categories` contains **0 rows** and `zones` contains **0 rows**.
   - Rather than masking this with synthetic fallbacks, the application now enforces honest setup states.

---

## 2. Canonical Database Schemas

The application data layer operates against 10 canonical PostgreSQL 17 relations:

```mermaid
erDiagram
    USERS ||--o{ GRIEVANCES : files
    USERS ||--o{ CONTRACTOR_PROFILES : owns
    USERS ||--o{ LOGIN_ATTEMPTS : logs
    USERS ||--o{ GRIEVANCE_UPLOAD_RESERVATIONS : reserves
    CATEGORIES ||--o{ GRIEVANCES : classifies
    CATEGORIES ||--o{ CONTRACTOR_PROFILES : specializes
    ZONES ||--o{ GRIEVANCES : locates
    GRIEVANCES ||--o{ CONTRACTOR_BIDS : receives
    GRIEVANCES ||--o{ STATUS_HISTORY : tracks
    GRIEVANCES ||--o{ GRIEVANCE_EVIDENCE : contains
    CONTRACTOR_PROFILES ||--o{ CONTRACTOR_BIDS : submits
```

### 2.1. Authoritative Table Specifications

1. **`public.users`** (1:1 mirror of `auth.users`)
   - `id uuid primary key references auth.users(id) on delete cascade`
   - `name text not null check (char_length(name) between 2 and 120)`
   - `email text not null unique`
   - `role public.user_role not null default 'citizen'` (`'citizen'`, `'staff'`, `'contractor'`, `'admin'`)
   - `confirmed_at timestamptz`, `created_at timestamptz`, `updated_at timestamptz`
2. **`public.categories`** (Reference data)
   - `id uuid primary key default gen_random_uuid()`
   - `name text not null unique`
   - `description text not null default ''`
3. **`public.zones`** (Controlled municipal list)
   - `name text primary key check (char_length(name) between 2 and 80)`
4. **`public.contractor_profiles`** (1:1 with contractor users)
   - `id uuid primary key references public.users(id) on delete cascade`
   - `business_name text not null check (char_length(business_name) between 2 and 120)`
   - `license_number text not null unique check (license_number ~ '^[A-Za-z0-9/\-]{4,60}$')`
   - `trade_category_id uuid not null references public.categories(id)`
   - `preferred_zones text[] not null check (array_length(preferred_zones, 1) between 1 and 10)`
   - `status public.profile_status not null default 'pending'` (`'pending'`, `'approved'`, `'rejected'`)
   - `rejection_reason text`, `approved_by uuid references public.users(id)`, `approved_at timestamptz`
   - `created_at timestamptz`, `updated_at timestamptz`
5. **`public.grievances`**
   - `id uuid primary key default gen_random_uuid()`
   - `citizen_id uuid not null references public.users(id)`
   - `category_id uuid not null references public.categories(id)`
   - `zone text not null references public.zones(name)`
   - `description text not null check (char_length(description) between 20 and 2000)`
   - `photos_url text[] not null default '{}' check (array_length(photos_url, 1) between 1 and 11)`
   - `status public.grievance_status not null default 'filed'` (`'filed'`, `'triaged'`, `'assigned'`, `'in_progress'`, `'resolved'`)
   - `priority public.priority_level` (`'low'`, `'medium'`, `'high'`, `'critical'`)
   - `assigned_contractor_id uuid references public.contractor_profiles(id)`
   - `created_at timestamptz`, `updated_at timestamptz`
6. **`public.contractor_bids`**
   - `id uuid primary key default gen_random_uuid()`
   - `contractor_id uuid not null references public.contractor_profiles(id)`
   - `grievance_id uuid not null references public.grievances(id) on delete cascade`
   - `bid_notes text not null check (char_length(bid_notes) between 10 and 1000)`
   - `status public.bid_status not null default 'submitted'` (`'submitted'`, `'awarded'`, `'rejected'`)
   - `created_at timestamptz`, `updated_at timestamptz`
   - `constraint uq_contractor_bid_per_grievance unique (contractor_id, grievance_id)`
7. **`public.status_history`** (Append-only audit trail)
   - `id uuid primary key default gen_random_uuid()`
   - `grievance_id uuid not null references public.grievances(id) on delete cascade`
   - `status public.grievance_status not null`
   - `updated_by uuid not null references public.users(id)`
   - `notes text not null default ''`
   - `"timestamp" timestamptz not null default now()`
   - `unique index idx_status_history_grievance_status on (grievance_id, status)`
8. **`public.login_attempts`** (Rate-limiting ledger)
   - `id bigint generated always as identity primary key`
   - `email text not null`, `ip inet not null`, `attempted_at timestamptz not null default now()`, `success boolean not null default false`
9. **`public.grievance_upload_reservations`** (Secure upload staging)
   - `id uuid primary key default gen_random_uuid()`
   - `citizen_id uuid not null references public.users(id) on delete cascade`
   - `created_at timestamptz default now()`, `expires_at timestamptz default (now() + interval '1 hour')`, `consumed_at timestamptz`
10. **`public.grievance_evidence`** (Relational evidence records)
    - `id uuid primary key default gen_random_uuid()`
    - `grievance_id uuid not null references public.grievances(id) on delete cascade`
    - `evidence_type public.evidence_type not null` (`'intake'`, `'fix_before'`, `'fix_after'`)
    - `storage_bucket text not null check ((evidence_type = 'intake' and storage_bucket = 'grievance-photos') or (evidence_type in ('fix_before', 'fix_after') and storage_bucket = 'fix-photos'))`
    - `file_path text not null check (char_length(file_path) between 5 and 500)`
    - `uploader_id uuid not null references public.users(id)`, `created_at timestamptz default now()`

---

## 3. Storage Architecture (Canonical 2-Bucket Specification)

- **Bucket 1: `grievance-photos`**
  - **Access:** Private
  - **Quota:** 5 MB per object (5,242,880 bytes)
  - **MIME Whitelist:** `image/webp`, `image/jpeg`, `image/png`
  - **Path Convention:** `grievances/{grievance_id}/{uuid}.{ext}`
  - **RLS Access:** Citizen owner insert/delete; Staff and Admin read; assigned contractor read.
- **Bucket 2: `fix-photos`**
  - **Access:** Private
  - **Quota:** 5 MB per object (5,242,880 bytes)
  - **MIME Whitelist:** `image/webp`, `image/jpeg`, `image/png`
  - **Path Convention:** `fixes/{grievance_id}/(before|after)/{uuid}.{ext}`
  - **RLS Access:** Assigned contractor insert; Staff, Admin, Citizen owner read.
- **URL Delivery:** All images delivered via short-lived signed URLs (60-minute TTL) minted server-side via `getSignedPhotoUrls()`. Raw public URLs are forbidden.

---

## 4. Comprehensive Route-to-Data Mapping

| Route Path | Role Context | Backing Query / Action | Empty State / Unconfigured State Handling |
| :--- | :--- | :--- | :--- |
| `/dashboard/citizen` | Citizen | `getCitizenDashboardData()` | Summary cards render 0; list renders *"No recent grievances found"* |
| `/dashboard/citizen/grievances` | Citizen | `getCitizenGrievances()` | Filterable table shows *"No grievances match your criteria"* |
| `/dashboard/citizen/grievances/new` | Citizen | `getCategoriesAndZones()`, `fileGrievance` | Amber alert if zones = 0 (*"Zones pending configuration"*); submission disabled |
| `/dashboard/citizen/grievances/[id]`| Citizen | `getGrievanceDetail(id)` | Renders *"Grievance Not Found"* if row missing or unauthorized |
| `/dashboard/citizen/profile` | Citizen | `getCurrentUser()`, `updateOwnName` | Renders user email, role, and editable name |
| `/dashboard/staff` | Staff | `getStaffDashboardData()` | Operations counters show 0; urgent queue renders *"Queue clear"* |
| `/dashboard/staff/queue` | Staff | `getStaffQueue()` | Triage queue table renders *"No grievances awaiting triage"* |
| `/dashboard/staff/grievances/[id]` | Staff | `getGrievanceDetail(id)`, `triageGrievance`, `awardBid` | Full municipal workbench with SLA countdown and auto-suggestions |
| `/dashboard/staff/contractors` | Staff | `getApprovedContractors()` | Directory renders *"No approved contractors currently registered"* |
| `/dashboard/staff/profile` | Staff | `getCurrentUser()` | Official department credentials |
| `/dashboard/contractor` | Contractor | `getContractorDashboardData()` | Overview displays verification banner, 0 active bids, 0 work orders |
| `/dashboard/contractor/opportunities` | Contractor | `getContractorOpportunities()` | Feed renders *"No triaged opportunities currently matching your trade and zones"* |
| `/dashboard/contractor/opportunities/[id]` | Contractor | `getGrievanceDetail(id)`, `submitBid` | Detail view with bid submission proposal form |
| `/dashboard/contractor/bids` | Contractor | `getMyBids()` | Table renders *"You have not submitted any bids yet"* |
| `/dashboard/contractor/work-orders` | Contractor | `getAssignedWorkOrders()` | Work orders list renders *"No active work orders assigned to you"* |
| `/dashboard/contractor/work-orders/[id]` | Contractor | `getGrievanceDetail(id)`, `startWork`, `submitFixConfirmation` | Fix proof upload console (before/after photos + closing notes) |
| `/dashboard/contractor/onboarding` | Contractor | `upsertContractorProfile` | Profile creation/resubmission form with license regex validation |
| `/dashboard/contractor/profile` | Contractor | `getCurrentUser()`, `getContractorProfile()` | Profile view with verification status badge |
| `/admin` | Admin | `getAdminMetrics()` | Aggregates live rows from `admin_get_metrics()` RPC |
| `/admin/users` | Admin | `getAdminUsers()` | Paginated, searchable user registry |
| `/admin/grievances` | Admin | `getAdminGrievances()` | Oversight list with status and zone filtering |
| `/admin/contractors` | Admin | `getAdminContractors()`, `approveContractor`, `rejectContractor` | Contractor verification queue with approval/rejection audit trail |
| `/admin/profile` | Admin | `getCurrentUser()` | Administrator profile |

---

## 5. Hosted Supabase Status & Required Actions

To transition from local test verification to live staging validation:
1. Apply migrations 09, 10, 11 (BLK-01).
2. Execute reference seed (`supabase/seed_staging.sql` or `supabase/seed.sql`) to populate canonical categories and municipal zones.
