-- ==============================================================================
-- NagarSaathi Migration 08: Supabase Realtime Publication & Replica Identity
-- Authoritative Source: architecture.md §1, §5.1; phases.md Phase 7
-- ==============================================================================

-- 1. Configure Replica Identity Full for reliable payload diffing on updates
alter table public.grievances          replica identity full;
alter table public.status_history      replica identity full;
alter table public.contractor_bids     replica identity full;
alter table public.contractor_profiles replica identity full;

-- 2. Add domain tables to the supabase_realtime publication
-- Realtime enforces RLS for postgres_changes; clients receive only authorized rows.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'grievances'
    ) then
      alter publication supabase_realtime add table public.grievances;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'status_history'
    ) then
      alter publication supabase_realtime add table public.status_history;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'contractor_bids'
    ) then
      alter publication supabase_realtime add table public.contractor_bids;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'contractor_profiles'
    ) then
      alter publication supabase_realtime add table public.contractor_profiles;
    end if;
  end if;
end $$;
