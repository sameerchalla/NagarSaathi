-- ==============================================================================
-- NagarSaathi Production Reference Seed
-- Authoritative Source: architecture.md §2.6, design.md D-B, PRD.md §1.2
-- Contains strictly verified canonical municipal categories.
-- Controlled municipal zones are "To Be Decided" and provided by the municipality
-- prior to cutover (architecture.md §2.6). Zero placeholder zones or mock users.
-- ==============================================================================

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
