-- ==============================================================================
-- NagarSaathi Migration 02: Core Relational Schema and Constraints
-- Authoritative Source: architecture.md §2.2
-- Order resolved to eliminate circular dependencies cleanly:
-- users -> categories -> zones -> contractor_profiles -> grievances -> bids -> status_history -> login_attempts -> reservations -> evidence
-- ==============================================================================

-- 1. Application User Profile (1:1 mirror of auth.users)
-- Source: architecture.md §2.2
create table if not exists public.users (
  id           uuid primary key references auth.users(id) on delete cascade,
  name         text not null check (char_length(name) between 2 and 120),
  email        text not null unique,
  role         public.user_role not null default 'citizen',
  confirmed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- 2. Grievance & Trade Categories (1:1 in Phase 1)
-- Source: architecture.md §2.2, PRD.md §1.2
create table if not exists public.categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  description text not null default ''
);

-- 3. Controlled Municipal Zones (Single-city jurisdiction)
-- Source: architecture.md §2.2, design.md D-B, D-F
create table if not exists public.zones (
  name text primary key check (char_length(name) between 2 and 80)
);

-- 4. Contractor Profiles (1:1 with contractor users)
-- Created before grievances so grievances.assigned_contractor_id foreign key resolves directly.
-- Source: architecture.md §2.2, PRD.md F-5
create table if not exists public.contractor_profiles (
  id                uuid primary key references public.users(id) on delete cascade,
  business_name     text not null check (char_length(business_name) between 2 and 120),
  license_number    text not null unique check (license_number ~ '^[A-Za-z0-9/\-]{4,60}$'),
  trade_category_id uuid not null references public.categories(id),
  preferred_zones   text[] not null check (array_length(preferred_zones, 1) between 1 and 10),
  status            public.profile_status not null default 'pending',
  rejection_reason  text check (rejection_reason is null or char_length(rejection_reason) between 10 and 500),
  approved_by       uuid references public.users(id),
  approved_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint approval_audit_consistent check (
    (status = 'approved') = (approved_by is not null and approved_at is not null)
  )
);

-- 5. Civic Grievances
-- Source: architecture.md §2.2, PRD.md F-1, F-3
create table if not exists public.grievances (
  id                     uuid primary key default gen_random_uuid(),
  citizen_id             uuid not null references public.users(id),
  category_id            uuid not null references public.categories(id),
  zone                   text not null references public.zones(name),
  description            text not null check (char_length(description) between 20 and 2000),
  photos_url             text[] not null default '{}'
                         check (array_length(photos_url, 1) between 1 and 11), -- 1–5 filing + up to 6 fix photos
  status                 public.grievance_status not null default 'filed',
  priority               public.priority_level,
  assigned_contractor_id uuid references public.contractor_profiles(id),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint assigned_requires_contractor check (
    (status in ('assigned', 'in_progress', 'resolved')) = (assigned_contractor_id is not null)
  ),
  constraint triaged_requires_priority check (
    status = 'filed' or priority is not null
  )
);

-- 6. Contractor Bids
-- Source: architecture.md §2.2, PRD.md F-6
create table if not exists public.contractor_bids (
  id            uuid primary key default gen_random_uuid(),
  contractor_id uuid not null references public.contractor_profiles(id),
  grievance_id  uuid not null references public.grievances(id) on delete cascade,
  bid_notes     text not null check (char_length(bid_notes) between 10 and 1000),
  status        public.bid_status not null default 'submitted',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint uq_contractor_bid_per_grievance unique (contractor_id, grievance_id)
);

-- 7. Status History (Immutable audit trail)
-- Binding decision D-A: Single public notes field, no internal-only notes in Phase 1.
-- Source: architecture.md §2.2, design.md D-A, PRD.md F-2
create table if not exists public.status_history (
  id           uuid primary key default gen_random_uuid(),
  grievance_id uuid not null references public.grievances(id) on delete cascade,
  status       public.grievance_status not null,
  updated_by   uuid not null references public.users(id),
  notes        text not null default '',
  "timestamp"  timestamptz not null default now()
);

-- 8. Login Attempts (Server-side auth rate limiting)
-- Source: architecture.md §2.2, §8.2
create table if not exists public.login_attempts (
  id           bigint generated always as identity primary key,
  email        text not null,
  ip           inet not null,
  attempted_at timestamptz not null default now(),
  success      boolean not null default false
);

-- 9. Grievance Upload Reservations (Secure client intake staging)
-- Prevents UUID squatting and unauthorized uploads to non-existent grievance paths.
create table if not exists public.grievance_upload_reservations (
  id           uuid primary key default gen_random_uuid(),
  citizen_id   uuid not null references public.users(id) on delete cascade,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default (now() + interval '1 hour'),
  consumed_at  timestamptz
);

-- 10. Granular Grievance Evidence
-- Explicitly separates intake photos (1–5), contractor before photos (1–3), and after photos (1–3).
-- Source: PRD.md F-1, F-7, screen-specs.md §3.4
create table if not exists public.grievance_evidence (
  id             uuid primary key default gen_random_uuid(),
  grievance_id   uuid not null references public.grievances(id) on delete cascade,
  evidence_type  public.evidence_type not null,
  storage_bucket text not null check (
    (evidence_type = 'intake' and storage_bucket = 'grievance-photos') or
    (evidence_type in ('fix_before', 'fix_after') and storage_bucket = 'fix-photos')
  ),
  file_path      text not null check (char_length(file_path) between 5 and 500),
  uploader_id    uuid not null references public.users(id),
  created_at     timestamptz not null default now(),
  unique (grievance_id, file_path)
);
