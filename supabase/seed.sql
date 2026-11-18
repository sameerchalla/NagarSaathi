-- ==============================================================================
-- NagarSaathi Development & Staging Reference Seed
-- Authoritative Source: architecture.md §2.6, design.md D-B, D-F, PRD.md §1.2
-- Used by local development tooling (e.g., supabase db reset).
-- WARNING: Do not execute this file against a production database.
-- Use supabase/seed_production.sql for production deployments.
-- ==============================================================================

-- 1. Canonical Municipal Categories
insert into public.categories (id, name, description)
values
  (
    'a0000000-0000-0000-0000-000000000001',
    'Roads & Potholes',
    'Potholes, damaged asphalt, road cave-ins, and uneven surfaces'
  ),
  (
    'a0000000-0000-0000-0000-000000000002',
    'Streetlights & Electrical',
    'Broken streetlights, dangling cables, fused poles, and dark stretches'
  ),
  (
    'a0000000-0000-0000-0000-000000000003',
    'Water Supply & Leakage',
    'Pipe bursts, low water pressure, contaminated supply, and tap damages'
  ),
  (
    'a0000000-0000-0000-0000-000000000004',
    'Sewage & Drainage',
    'Overflowing manholes, choked sewer lines, and backflow problems'
  ),
  (
    'a0000000-0000-0000-0000-000000000005',
    'Garbage & Sanitation',
    'Unattended waste piles, uncleaned community bins, and illegal dumping'
  ),
  (
    'a0000000-0000-0000-0000-000000000006',
    'Parks & Public Spaces',
    'Broken park benches, damaged walking tracks, and overgrown wild shrubs'
  )
on conflict (name) do update set
  description = excluded.description;

-- 2. Development Placeholder Zones (Decision D-F, architecture.md §2.6)
-- Retained strictly for local prototype development and staging UI verification.
insert into public.zones (name)
values
  ('Zone 1 — Central'),
  ('Zone 2 — North Ridge'),
  ('Zone 3 — South Extension'),
  ('Zone 4 — East Market'),
  ('Zone 5 — West Enclave'),
  ('Zone 6 — Industrial Area'),
  ('Zone 7 — Tech Corridor'),
  ('Zone 8 — Outer East')
on conflict (name) do nothing;
