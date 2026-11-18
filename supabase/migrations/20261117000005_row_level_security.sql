-- ==============================================================================
-- NagarSaathi Migration 05: Row-Level Security (RLS) Policies
-- Authoritative Source: architecture.md §3
-- ==============================================================================

-- 1. Enable RLS and Force RLS on all domain tables
alter table public.users                         enable row level security;
alter table public.categories                    enable row level security;
alter table public.zones                         enable row level security;
alter table public.contractor_profiles           enable row level security;
alter table public.grievances                    enable row level security;
alter table public.contractor_bids               enable row level security;
alter table public.status_history                enable row level security;
alter table public.login_attempts                enable row level security;
alter table public.grievance_upload_reservations enable row level security;
alter table public.grievance_evidence            enable row level security;

alter table public.users                         force row level security;
alter table public.categories                    force row level security;
alter table public.zones                         force row level security;
alter table public.contractor_profiles           force row level security;
alter table public.grievances                    force row level security;
alter table public.contractor_bids               force row level security;
alter table public.status_history                force row level security;
alter table public.login_attempts                force row level security;
alter table public.grievance_upload_reservations force row level security;
alter table public.grievance_evidence            force row level security;

-- ==============================================================================
-- 2. Policies: public.users
-- ==============================================================================
drop policy if exists users_select_self on public.users;
create policy users_select_self on public.users
  for select using (id = auth.uid());

drop policy if exists users_select_admin on public.users;
create policy users_select_admin on public.users
  for select using (public.current_user_role() = 'admin');

-- Field-level security: row filtering guarantees users update only their own profile.
-- Immutability of protected columns (id, role, email, confirmed_at, created_at) is strictly
-- enforced at the engine level by trigger public.trg_users_field_immutability,
-- completely avoiding recursive subqueries on public.users.
drop policy if exists users_update_self on public.users;
create policy users_update_self on public.users
  for update
  using (id = auth.uid())
  with check (id = auth.uid());

-- ==============================================================================
-- 3. Policies: public.categories (Reference Data)
-- ==============================================================================
drop policy if exists categories_read_all on public.categories;
create policy categories_read_all on public.categories
  for select using (auth.uid() is not null);

-- ==============================================================================
-- 4. Policies: public.zones (Reference Data)
-- ==============================================================================
drop policy if exists zones_read_all on public.zones;
create policy zones_read_all on public.zones
  for select using (auth.uid() is not null);

-- ==============================================================================
-- 5. Policies: public.contractor_profiles
-- ==============================================================================
drop policy if exists profiles_owner_select on public.contractor_profiles;
create policy profiles_owner_select on public.contractor_profiles
  for select using (id = auth.uid());

drop policy if exists profiles_owner_insert on public.contractor_profiles;
create policy profiles_owner_insert on public.contractor_profiles
  for insert with check (
    id = auth.uid()
    and public.current_user_role() = 'contractor'
    and status = 'pending'
    and approved_by is null
    and approved_at is null
  );

drop policy if exists profiles_owner_resubmit on public.contractor_profiles;
create policy profiles_owner_resubmit on public.contractor_profiles
  for update using (
    id = auth.uid()
    and status in ('pending', 'rejected')
  )
  with check (
    id = auth.uid()
    and status = 'pending'
    and approved_by is null
    and approved_at is null
  );

drop policy if exists profiles_staff_select_approved on public.contractor_profiles;
create policy profiles_staff_select_approved on public.contractor_profiles
  for select using (
    public.current_user_role() = 'staff'
    and status = 'approved'
  );

drop policy if exists profiles_admin_all on public.contractor_profiles;
create policy profiles_admin_all on public.contractor_profiles
  for all using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

-- ==============================================================================
-- 6. Policies: public.grievances
-- ==============================================================================
drop policy if exists grievances_citizen_select on public.grievances;
create policy grievances_citizen_select on public.grievances
  for select using (citizen_id = auth.uid());

drop policy if exists grievances_citizen_insert on public.grievances;
create policy grievances_citizen_insert on public.grievances
  for insert with check (
    citizen_id = auth.uid()
    and public.current_user_role() = 'citizen'
    and status = 'filed'
    and priority is null
    and assigned_contractor_id is null
  );

drop policy if exists grievances_staff_select on public.grievances;
create policy grievances_staff_select on public.grievances
  for select using (public.current_user_role() = 'staff');

drop policy if exists grievances_staff_update on public.grievances;
create policy grievances_staff_update on public.grievances
  for update using (public.current_user_role() = 'staff')
  with check (
    public.current_user_role() = 'staff'
    and status in ('triaged', 'assigned')
  );

drop policy if exists grievances_contractor_select on public.grievances;
create policy grievances_contractor_select on public.grievances
  for select using (
    public.current_user_role() = 'contractor'
    and (
      assigned_contractor_id = auth.uid()
      or (
        status = 'triaged'
        and exists (
          select 1 from public.contractor_profiles p
          where p.id = auth.uid()
            and p.status = 'approved'
            and p.trade_category_id = grievances.category_id
            and grievances.zone = any (p.preferred_zones)
        )
      )
    )
  );

-- Contractor updates restricted strictly to progress transitions; core grievance data is immutable
drop policy if exists grievances_contractor_update on public.grievances;
create policy grievances_contractor_update on public.grievances
  for update using (
    public.current_user_role() = 'contractor'
    and assigned_contractor_id = auth.uid()
    and status in ('assigned', 'in_progress')
  )
  with check (
    assigned_contractor_id = auth.uid()
    and status in ('in_progress', 'resolved')
    and citizen_id = (select citizen_id from public.grievances where id = grievances.id)
    and category_id = (select category_id from public.grievances where id = grievances.id)
    and zone = (select zone from public.grievances where id = grievances.id)
    and priority is not distinct from (select priority from public.grievances where id = grievances.id)
  );

drop policy if exists grievances_admin_select on public.grievances;
create policy grievances_admin_select on public.grievances
  for select using (public.current_user_role() = 'admin');

-- ==============================================================================
-- 7. Policies: public.contractor_bids
-- ==============================================================================
drop policy if exists bids_contractor_select on public.contractor_bids;
create policy bids_contractor_select on public.contractor_bids
  for select using (contractor_id = auth.uid());

drop policy if exists bids_contractor_insert on public.contractor_bids;
create policy bids_contractor_insert on public.contractor_bids
  for insert with check (
    contractor_id = auth.uid()
    and status = 'submitted'
    and exists (
      select 1 from public.contractor_profiles p
      where p.id = auth.uid() and p.status = 'approved'
    )
    and exists (
      select 1 from public.grievances g
      where g.id = grievance_id and g.status = 'triaged'
    )
  );

drop policy if exists bids_staff_select on public.contractor_bids;
create policy bids_staff_select on public.contractor_bids
  for select using (public.current_user_role() = 'staff');

drop policy if exists bids_staff_decide on public.contractor_bids;
create policy bids_staff_decide on public.contractor_bids
  for update using (public.current_user_role() = 'staff')
  with check (status in ('awarded', 'rejected'));

drop policy if exists bids_admin_select on public.contractor_bids;
create policy bids_admin_select on public.contractor_bids
  for select using (public.current_user_role() = 'admin');

-- ==============================================================================
-- 8. Policies: public.status_history (Append-Only)
-- ==============================================================================
drop policy if exists history_citizen_select on public.status_history;
create policy history_citizen_select on public.status_history
  for select using (
    exists (
      select 1 from public.grievances g
      where g.id = grievance_id and g.citizen_id = auth.uid()
    )
  );

drop policy if exists history_contractor_select on public.status_history;
create policy history_contractor_select on public.status_history
  for select using (
    exists (
      select 1 from public.grievances g
      where g.id = grievance_id and g.assigned_contractor_id = auth.uid()
    )
  );

drop policy if exists history_staff_admin_select on public.status_history;
create policy history_staff_admin_select on public.status_history
  for select using (public.current_user_role() in ('staff', 'admin'));

drop policy if exists history_insert_actors on public.status_history;
create policy history_insert_actors on public.status_history
  for insert with check (
    updated_by = auth.uid()
    and (
      (
        public.current_user_role() = 'citizen'
        and status = 'filed'
        and exists (
          select 1 from public.grievances g
          where g.id = grievance_id and g.citizen_id = auth.uid()
        )
      )
      or (
        public.current_user_role() = 'staff'
        and status in ('triaged', 'assigned')
      )
      or (
        public.current_user_role() = 'contractor'
        and status in ('in_progress', 'resolved')
        and exists (
          select 1 from public.grievances g
          where g.id = grievance_id and g.assigned_contractor_id = auth.uid()
        )
      )
    )
  );

-- ==============================================================================
-- 9. Policies: public.grievance_upload_reservations
-- ==============================================================================
drop policy if exists reservations_select_own on public.grievance_upload_reservations;
create policy reservations_select_own on public.grievance_upload_reservations
  for select using (citizen_id = auth.uid());

drop policy if exists reservations_insert_own on public.grievance_upload_reservations;
create policy reservations_insert_own on public.grievance_upload_reservations
  for insert with check (
    citizen_id = auth.uid()
    and public.current_user_role() = 'citizen'
  );

drop policy if exists reservations_delete_own on public.grievance_upload_reservations;
create policy reservations_delete_own on public.grievance_upload_reservations
  for delete using (citizen_id = auth.uid());

-- ==============================================================================
-- 10. Policies: public.grievance_evidence
-- ==============================================================================
drop policy if exists evidence_select_scoped on public.grievance_evidence;
create policy evidence_select_scoped on public.grievance_evidence
  for select using (
    exists (
      select 1 from public.grievances g
      where g.id = grievance_id
        and (
          public.current_user_role() in ('staff', 'admin')
          or g.citizen_id = auth.uid()
          or g.assigned_contractor_id = auth.uid()
          or (
            g.status = 'triaged'
            and exists (
              select 1 from public.contractor_profiles p
              where p.id = auth.uid()
                and p.status = 'approved'
                and p.trade_category_id = g.category_id
                and g.zone = any (p.preferred_zones)
            )
          )
        )
    )
  );

drop policy if exists evidence_insert_citizen on public.grievance_evidence;
create policy evidence_insert_citizen on public.grievance_evidence
  for insert with check (
    uploader_id = auth.uid()
    and evidence_type = 'intake'
    and exists (
      select 1 from public.grievances g
      where g.id = grievance_id
        and g.citizen_id = auth.uid()
    )
  );

drop policy if exists evidence_insert_contractor on public.grievance_evidence;
create policy evidence_insert_contractor on public.grievance_evidence
  for insert with check (
    uploader_id = auth.uid()
    and evidence_type in ('fix_before', 'fix_after')
    and exists (
      select 1 from public.grievances g
      where g.id = grievance_id
        and g.assigned_contractor_id = auth.uid()
        and g.status in ('assigned', 'in_progress')
    )
  );
