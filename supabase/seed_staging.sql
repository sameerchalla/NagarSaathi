-- ==============================================================================
-- NagarSaathi Staging Reference Seed
-- Authoritative Source: architecture.md §2.6, design.md D-B, D-F, PRD.md §1.2
-- Safe for hosted staging verification environments.
-- Contains canonical categories and staging verification zones.
-- WARNING: Do not execute against production database.
-- ==============================================================================

-- 1. Canonical Municipal Categories (PRD §1.2)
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

-- 2. Staging Verification Zones (architecture.md §2.6, Decision D-F)
-- These 8 zones provide full jurisdictional test coverage for staging E2E workflows.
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
