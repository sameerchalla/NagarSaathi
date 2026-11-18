-- ==============================================================================
-- NagarSaathi Migration 01: Extensions and Canonical Enums
-- Authoritative Source: architecture.md §2.1
-- ==============================================================================

-- 1. Required Extensions
create extension if not exists "pgcrypto" with schema extensions;

-- 2. User Roles (4 canonical platform personas)
-- Source: PRD.md §3, architecture.md §2.1
do $$
begin
  if not exists (select 1 from pg_type where typname = 'user_role') then
    create type public.user_role as enum (
      'citizen',
      'staff',
      'contractor',
      'admin'
    );
  end if;
end $$;

-- 3. Grievance Status (5 canonical forward-only states)
-- Source: PRD.md §1.2, architecture.md §2.1, design.md §2
do $$
begin
  if not exists (select 1 from pg_type where typname = 'grievance_status') then
    create type public.grievance_status as enum (
      'filed',
      'triaged',
      'assigned',
      'in_progress',
      'resolved'
    );
  end if;
end $$;

-- 4. Priority Level (SLA urgency classification)
-- Source: PRD.md F-3, architecture.md §2.1, design.md D-C
do $$
begin
  if not exists (select 1 from pg_type where typname = 'priority_level') then
    create type public.priority_level as enum (
      'low',
      'medium',
      'high',
      'critical'
    );
  end if;
end $$;

-- 5. Contractor Profile Status (Verification lifecycle)
-- Source: PRD.md F-5, architecture.md §2.1
do $$
begin
  if not exists (select 1 from pg_type where typname = 'profile_status') then
    create type public.profile_status as enum (
      'pending',
      'approved',
      'rejected'
    );
  end if;
end $$;

-- 6. Contractor Bid Status (Competitive dispatch)
-- Source: PRD.md F-6, architecture.md §2.1
do $$
begin
  if not exists (select 1 from pg_type where typname = 'bid_status') then
    create type public.bid_status as enum (
      'submitted',
      'awarded',
      'rejected'
    );
  end if;
end $$;

-- 7. Evidence Types (Granular media classification)
-- Source: PRD.md F-1, F-7, screen-specs.md §3.4
do $$
begin
  if not exists (select 1 from pg_type where typname = 'evidence_type') then
    create type public.evidence_type as enum (
      'intake',
      'fix_before',
      'fix_after'
    );
  end if;
end $$;
