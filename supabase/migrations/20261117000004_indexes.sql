-- ==============================================================================
-- NagarSaathi Migration 04: Performance & Query Optimization Indexes
-- Authoritative Source: architecture.md §2.4
-- ==============================================================================

-- 1. Grievance Indexes
create index if not exists idx_grievances_citizen
  on public.grievances (citizen_id, created_at desc);

create index if not exists idx_grievances_status
  on public.grievances (status, priority, created_at);

create index if not exists idx_grievances_zone_cat
  on public.grievances (zone, category_id)
  where status = 'triaged';

create index if not exists idx_grievances_contractor
  on public.grievances (assigned_contractor_id)
  where assigned_contractor_id is not null;

create index if not exists idx_grievances_desc_search
  on public.grievances using gin (to_tsvector('english', description));

-- 2. Contractor Bid Indexes
create index if not exists idx_bids_grievance
  on public.contractor_bids (grievance_id, status);

create index if not exists idx_bids_contractor
  on public.contractor_bids (contractor_id, created_at desc);

-- Defense-in-depth: Guaranteed engine-level constraint that a grievance never has >1 awarded bid
create unique index if not exists idx_only_one_awarded_bid
  on public.contractor_bids (grievance_id)
  where status = 'awarded';

-- 3. Status History Indexes
create index if not exists idx_history_grievance
  on public.status_history (grievance_id, "timestamp");

-- 4. Contractor Profile Indexes
create index if not exists idx_profiles_status
  on public.contractor_profiles (status);

create index if not exists idx_profiles_match
  on public.contractor_profiles (trade_category_id)
  where status = 'approved';

create index if not exists idx_profiles_zones
  on public.contractor_profiles using gin (preferred_zones);

-- 5. Login Attempts Rate-Limiting Indexes
create index if not exists idx_login_attempts_window
  on public.login_attempts (email, attempted_at desc);

create index if not exists idx_login_attempts_ip
  on public.login_attempts (ip, attempted_at desc);

-- 6. Evidence & Reservation Indexes
create index if not exists idx_evidence_grievance_type
  on public.grievance_evidence (grievance_id, evidence_type);

create index if not exists idx_upload_reservations_citizen
  on public.grievance_upload_reservations (citizen_id, expires_at);
