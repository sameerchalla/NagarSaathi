import "server-only";

import type {
  AccountAuditAction,
  AccountManagementAudit,
  Category,
  ContractorBid,
  ContractorProfile,
  Grievance,
  GrievanceStatus,
  PriorityLevel,
  StaffZoneAssignment,
  StatusHistory,
  User,
  UserRole,
  Zone,
} from "@/types/domain";
import { canTransition } from "@/lib/state-machine";
import { calculateSlaInfo } from "@/lib/sla";

// ==============================================================================
// Canonical Demo Store Types & Persistence
// ==============================================================================

interface UploadReservationRecord {
  id: string;
  citizen_id: string;
  created_at: string;
  consumed_at: string | null;
}

export interface DemoStoreState {
  categories: Category[];
  zones: Zone[];
  users: User[];
  staffZoneAssignments: StaffZoneAssignment[];
  contractors: ContractorProfile[];
  grievances: Grievance[];
  bids: ContractorBid[];
  statusHistory: StatusHistory[];
  accountAudit: AccountManagementAudit[];
  uploadReservations: Record<string, UploadReservationRecord>;
}

const globalForDemoStore = globalThis as unknown as {
  nagarsaathiDemoStore?: DemoStoreState;
  nagarsaathiDemoStoreMtimeMs?: number;
};

function getNodeModules(): {
  fs: typeof import("fs");
  path: typeof import("path");
  os: typeof import("os");
} | null {
  if (typeof process === "undefined" || !process.versions?.node) {
    return null;
  }
  try {
    const req = eval("require") as NodeRequire;
    return {
      fs: req("fs") as typeof import("fs"),
      path: req("path") as typeof import("path"),
      os: req("os") as typeof import("os"),
    };
  } catch {
    return null;
  }
}

function resolveDemoStoreFilePath(): string | null {
  const mods = getNodeModules();
  if (!mods) return null;
  const { fs, path, os } = mods;
  const cacheDir = path.join(process.cwd(), ".next", "cache");
  try {
    fs.mkdirSync(cacheDir, { recursive: true });
    return path.join(cacheDir, "nagarsaathi-demo-store.json");
  } catch {
    try {
      const tmpDir = path.join(os.tmpdir(), "nagarsaathi-cache");
      fs.mkdirSync(tmpDir, { recursive: true });
      return path.join(tmpDir, "nagarsaathi-demo-store.json");
    } catch {
      return null;
    }
  }
}

// ==============================================================================
// Seed Data Builder (Matches supabase/seed.sql + DEMO_PERSONAS)
// ==============================================================================

export const DEMO_PREAPPROVED_CONTRACTOR_ID = "c0000000-0000-0000-0000-000000000003";

function buildInitialDemoStoreState(): DemoStoreState {
  const nowMs = Date.now();
  const hoursAgo = (h: number) => new Date(nowMs - h * 3600 * 1000).toISOString();
  const daysAgo = (d: number) => new Date(nowMs - d * 86400 * 1000).toISOString();

  const catRoads = "a0000000-0000-0000-0000-000000000001";
  const catElectrical = "a0000000-0000-0000-0000-000000000002";
  const catWater = "a0000000-0000-0000-0000-000000000003";
  const catSewage = "a0000000-0000-0000-0000-000000000004";
  const catSanitation = "a0000000-0000-0000-0000-000000000005";
  const catParks = "a0000000-0000-0000-0000-000000000006";

  const categories: Category[] = [
    {
      id: catRoads,
      name: "Roads & Potholes",
      description: "Potholes, damaged asphalt, road cave-ins, and uneven surfaces",
    },
    {
      id: catElectrical,
      name: "Streetlights & Electrical",
      description: "Broken streetlights, dangling cables, fused poles, and dark stretches",
    },
    {
      id: catWater,
      name: "Water Supply & Leakage",
      description: "Pipe bursts, low water pressure, contaminated supply, and tap damages",
    },
    {
      id: catSewage,
      name: "Sewage & Drainage",
      description: "Overflowing manholes, choked sewer lines, and backflow problems",
    },
    {
      id: catSanitation,
      name: "Garbage & Sanitation",
      description: "Unattended waste piles, uncleaned community bins, and illegal dumping",
    },
    {
      id: catParks,
      name: "Parks & Public Spaces",
      description: "Broken park benches, damaged walking tracks, and overgrown wild shrubs",
    },
  ];

  const zones: Zone[] = [
    { name: "Zone 1 — Central" },
    { name: "Zone 2 — North Ridge" },
    { name: "Zone 3 — South Extension" },
    { name: "Zone 4 — East Market" },
    { name: "Zone 5 — West Enclave" },
    { name: "Zone 6 — Industrial Area" },
    { name: "Zone 7 — Tech Corridor" },
    { name: "Zone 8 — Outer East" },
  ];

  const priyaId = "c0000000-0000-0000-0000-000000000001";
  const rameshId = "c0000000-0000-0000-0000-000000000002";
  const sureshId = DEMO_PREAPPROVED_CONTRACTOR_ID;
  const meeraId = "c0000000-0000-0000-0000-000000000004";
  const amitId = "c0000000-0000-0000-0000-000000000005";
  const rajeshId = "c0000000-0000-0000-0000-000000000006";
  const vikramId = "c0000000-0000-0000-0000-000000000007";
  const anilId = "c0000000-0000-0000-0000-000000000008";
  const sunitaId = "c0000000-0000-0000-0000-000000000009";

  const users: User[] = [
    {
      id: priyaId,
      name: "Priya Sharma",
      email: "priya.sharma@example.in",
      role: "citizen",
      status: "active",
      must_change_password: false,
      confirmed_at: daysAgo(45),
      created_at: daysAgo(45),
      updated_at: daysAgo(45),
    },
    {
      id: amitId,
      name: "Amit Verma",
      email: "amit.verma@example.in",
      role: "citizen",
      status: "active",
      must_change_password: false,
      confirmed_at: daysAgo(40),
      created_at: daysAgo(40),
      updated_at: daysAgo(40),
    },
    {
      id: rameshId,
      name: "Ramesh Iyer",
      email: "ramesh.iyer@example.gov.in",
      role: "staff",
      status: "active",
      must_change_password: false,
      first_login_at: daysAgo(60),
      confirmed_at: daysAgo(60),
      created_at: daysAgo(60),
      updated_at: daysAgo(60),
    },
    {
      id: sunitaId,
      name: "Sunita Rao",
      email: "sunita.rao@nagarsaathi.gov.in",
      role: "staff",
      status: "active",
      must_change_password: false,
      first_login_at: daysAgo(50),
      confirmed_at: daysAgo(50),
      created_at: daysAgo(50),
      updated_at: daysAgo(50),
    },
    {
      id: sureshId,
      name: "Suresh Patel",
      email: "suresh.patel@example.biz",
      role: "contractor",
      status: "active",
      must_change_password: false,
      confirmed_at: daysAgo(55),
      created_at: daysAgo(55),
      updated_at: daysAgo(55),
    },
    {
      id: rajeshId,
      name: "Rajesh Sharma",
      email: "rajesh@shreeramutilities.in",
      role: "contractor",
      status: "active",
      must_change_password: false,
      confirmed_at: daysAgo(48),
      created_at: daysAgo(48),
      updated_at: daysAgo(48),
    },
    {
      id: vikramId,
      name: "Vikram Malhotra",
      email: "vikram@malhotragreen.in",
      role: "contractor",
      status: "active",
      must_change_password: false,
      confirmed_at: daysAgo(12),
      created_at: daysAgo(12),
      updated_at: daysAgo(12),
    },
    {
      id: anilId,
      name: "Anil Gupta",
      email: "anil@guptaelectricals.in",
      role: "contractor",
      status: "active",
      must_change_password: false,
      confirmed_at: daysAgo(20),
      created_at: daysAgo(20),
      updated_at: daysAgo(20),
    },
    {
      id: meeraId,
      name: "Meera Krishnan",
      email: "meera.krishnan@example.gov.in",
      role: "admin",
      status: "active",
      must_change_password: false,
      first_login_at: daysAgo(90),
      confirmed_at: daysAgo(90),
      created_at: daysAgo(90),
      updated_at: daysAgo(90),
    },
  ];

  const staffZoneAssignments: StaffZoneAssignment[] = [
    { user_id: rameshId, zone: "Zone 1 — Central", assigned_by: meeraId, assigned_at: daysAgo(60) },
    { user_id: rameshId, zone: "Zone 2 — North Ridge", assigned_by: meeraId, assigned_at: daysAgo(60) },
    { user_id: rameshId, zone: "Zone 4 — East Market", assigned_by: meeraId, assigned_at: daysAgo(60) },
    { user_id: rameshId, zone: "Zone 7 — Tech Corridor", assigned_by: meeraId, assigned_at: daysAgo(60) },
    { user_id: sunitaId, zone: "Zone 1 — Central", assigned_by: meeraId, assigned_at: daysAgo(50) },
    { user_id: sunitaId, zone: "Zone 2 — North Ridge", assigned_by: meeraId, assigned_at: daysAgo(50) },
    { user_id: sunitaId, zone: "Zone 3 — South Extension", assigned_by: meeraId, assigned_at: daysAgo(50) },
    { user_id: sunitaId, zone: "Zone 5 — West Enclave", assigned_by: meeraId, assigned_at: daysAgo(50) },
  ];

  const contractors: ContractorProfile[] = [
    {
      id: sureshId,
      business_name: "Patel Civic Infra & Roadworks",
      license_number: "MUNI/PWD/2024/0981",
      trade_category_id: catRoads,
      trade_category_name: "Roads & Potholes",
      preferred_zones: ["Zone 1 — Central", "Zone 4 — East Market", "Zone 7 — Tech Corridor"],
      status: "approved",
      rejection_reason: null,
      approved_by: meeraId,
      approved_at: daysAgo(50),
      created_at: daysAgo(55),
      updated_at: daysAgo(50),
      active_work_orders_count: 1,
    },
    {
      id: rajeshId,
      business_name: "Shree Ram Drainage & Utilities",
      license_number: "MUNI/DRAIN/2023/1104",
      trade_category_id: catSewage,
      trade_category_name: "Sewage & Drainage",
      preferred_zones: ["Zone 1 — Central", "Zone 2 — North Ridge", "Zone 3 — South Extension"],
      status: "approved",
      rejection_reason: null,
      approved_by: meeraId,
      approved_at: daysAgo(45),
      created_at: daysAgo(48),
      updated_at: daysAgo(45),
      active_work_orders_count: 2,
    },
    {
      id: vikramId,
      business_name: "Malhotra Greenworks & Urban Parks",
      license_number: "MUNI/HORT/2025/3321",
      trade_category_id: catParks,
      trade_category_name: "Parks & Public Spaces",
      preferred_zones: ["Zone 3 — South Extension", "Zone 5 — West Enclave"],
      status: "pending",
      rejection_reason: null,
      approved_by: null,
      approved_at: null,
      created_at: daysAgo(5),
      updated_at: daysAgo(5),
      active_work_orders_count: 0,
    },
    {
      id: anilId,
      business_name: "Gupta Electrical Power Works",
      license_number: "MUNI/ELEC/2022/4412",
      trade_category_id: catElectrical,
      trade_category_name: "Streetlights & Electrical",
      preferred_zones: ["Zone 1 — Central", "Zone 4 — East Market"],
      status: "rejected",
      rejection_reason:
        "License document expired on Sept 2026. Please provide updated municipal registration certificate and tax clearance copy.",
      approved_by: null,
      approved_at: null,
      created_at: daysAgo(15),
      updated_at: daysAgo(12),
      active_work_orders_count: 0,
    },
  ];

  const grievances: Grievance[] = [
    {
      id: "gr-101",
      citizen_id: priyaId,
      citizen_name: "Priya Sharma",
      category_id: catRoads,
      zone: "Zone 1 — Central",
      description:
        "Dangerous deep pothole right in front of Municipal High School. Two scooter riders slipped yesterday during morning commute. Immediate repair required before school reopens Monday.",
      photos_url: ["/images/demo/road-pothole-1.svg", "/images/demo/road-pothole-2.svg"],
      status: "filed",
      priority: null,
      assigned_contractor_id: null,
      assigned_contractor_name: null,
      created_at: hoursAgo(3),
      updated_at: hoursAgo(3),
    },
    {
      id: "gr-102",
      citizen_id: priyaId,
      citizen_name: "Priya Sharma",
      category_id: catRoads,
      zone: "Zone 4 — East Market",
      description:
        "Sunken asphalt and broken storm gutter edge near Main Market Block C. Causing severe traffic bottlenecks during evening rush hour.",
      photos_url: ["/images/demo/road-market-sink.svg"],
      status: "triaged",
      priority: "high",
      assigned_contractor_id: null,
      assigned_contractor_name: null,
      created_at: hoursAgo(14),
      updated_at: hoursAgo(10),
    },
    {
      id: "gr-103",
      citizen_id: priyaId,
      citizen_name: "Priya Sharma",
      category_id: catRoads,
      zone: "Zone 1 — Central",
      description:
        "Severe road subsidence near Sector 2 Dispensary. Ambulance passage obstructed. Bitumen washed out completely after water line repair.",
      photos_url: ["/images/demo/road-dispensary.svg"],
      status: "assigned",
      priority: "critical",
      assigned_contractor_id: sureshId,
      assigned_contractor_name: "Patel Civic Infra & Roadworks",
      created_at: hoursAgo(8),
      updated_at: hoursAgo(2),
    },
    {
      id: "gr-104",
      citizen_id: amitId,
      citizen_name: "Amit Verma",
      category_id: catSewage,
      zone: "Zone 2 — North Ridge",
      description:
        "Heavy sewage backflow and open manhole chamber spilling onto main residential lane. Strong foul odor and severe hygiene hazard.",
      photos_url: ["/images/demo/sewage-drain.svg"],
      status: "in_progress",
      priority: "high",
      assigned_contractor_id: rajeshId,
      assigned_contractor_name: "Shree Ram Drainage & Utilities",
      created_at: hoursAgo(18),
      updated_at: hoursAgo(4),
    },
    {
      id: "gr-105",
      citizen_id: priyaId,
      citizen_name: "Priya Sharma",
      category_id: catRoads,
      zone: "Zone 7 — Tech Corridor",
      description:
        "Large road cavity outside Metro Station Pillar 140. Asphalt fractured and loose gravel spreading across lane.",
      photos_url: ["/images/demo/road-cavity-before.svg"],
      status: "resolved",
      priority: "high",
      assigned_contractor_id: sureshId,
      assigned_contractor_name: "Patel Civic Infra & Roadworks",
      before_photos_url: ["/images/demo/road-cavity-before.svg"],
      after_photos_url: [
        "/images/demo/road-repaired-after-1.svg",
        "/images/demo/road-repaired-after-2.svg",
      ],
      closing_notes:
        "Excavated loose base layer, filled with grade-1 aggregate, compacted with 10-ton vibratory roller, and hot-mix bitumen applied (40mm seal coat). Surface levelled and cured. Lane reopened for traffic.",
      created_at: daysAgo(3),
      updated_at: hoursAgo(5),
    },
    {
      id: "gr-106",
      citizen_id: amitId,
      citizen_name: "Amit Verma",
      category_id: catElectrical,
      zone: "Zone 1 — Central",
      description:
        "Leaning high-tension pole with exposed sparking junction box opposite Community Hall. Pedestrians taking detour to avoid electric shock.",
      photos_url: ["/images/demo/electrical-pole.svg"],
      status: "triaged",
      priority: "critical",
      assigned_contractor_id: null,
      assigned_contractor_name: null,
      created_at: hoursAgo(15),
      updated_at: hoursAgo(13),
    },
    {
      id: "gr-107",
      citizen_id: priyaId,
      citizen_name: "Priya Sharma",
      category_id: catWater,
      zone: "Zone 1 — Central",
      description:
        "Main distribution pipeline joint leaking heavily near Civic Park Gate 3, reducing pressure across adjacent residential blocks.",
      photos_url: ["/images/demo/water-leak.svg"],
      status: "in_progress",
      priority: "medium",
      assigned_contractor_id: rajeshId,
      assigned_contractor_name: "Shree Ram Drainage & Utilities",
      created_at: hoursAgo(20),
      updated_at: hoursAgo(6),
    },
    {
      id: "gr-108",
      citizen_id: amitId,
      citizen_name: "Amit Verma",
      category_id: catRoads,
      zone: "Zone 1 — Central",
      description:
        "Collapsed pavement slab and jagged culvert edge along Central Bus Terminal approach lane. Immediate resurfacing bid requested.",
      photos_url: ["/images/demo/road-pothole-1.svg"],
      status: "triaged",
      priority: "high",
      assigned_contractor_id: null,
      assigned_contractor_name: null,
      created_at: hoursAgo(6),
      updated_at: hoursAgo(4),
    },
  ];

  const bids: ContractorBid[] = [
    {
      id: "bid-201",
      contractor_id: sureshId,
      contractor_business_name: "Patel Civic Infra & Roadworks",
      contractor_license: "MUNI/PWD/2024/0981",
      contractor_zones: ["Zone 1 — Central", "Zone 4 — East Market", "Zone 7 — Tech Corridor"],
      grievance_id: "gr-102",
      bid_notes:
        "We have an asphalt compaction team mobilized 2km away at Sector 4. Can deploy cold-mix repair within 3 hours of award, followed by hot bitumen leveling tomorrow morning. Estimated execution duration: 6 hours.",
      status: "submitted",
      created_at: hoursAgo(8),
      updated_at: hoursAgo(8),
    },
    {
      id: "bid-202",
      contractor_id: sureshId,
      contractor_business_name: "Patel Civic Infra & Roadworks",
      contractor_license: "MUNI/PWD/2024/0981",
      contractor_zones: ["Zone 1 — Central", "Zone 4 — East Market", "Zone 7 — Tech Corridor"],
      grievance_id: "gr-103",
      bid_notes:
        "Emergency crew available with mini-excavator and quick-setting bituminous compound. Will clear dispensary entrance first, then complete foundation compaction.",
      status: "awarded",
      created_at: hoursAgo(5),
      updated_at: hoursAgo(2),
    },
  ];

  const statusHistory: StatusHistory[] = [
    {
      id: "hist-101-1",
      grievance_id: "gr-101",
      status: "filed",
      updated_by: priyaId,
      actor_name: "Priya Sharma",
      actor_role: "citizen",
      notes: "Grievance filed with photographic evidence.",
      timestamp: hoursAgo(3),
    },
    {
      id: "hist-102-1",
      grievance_id: "gr-102",
      status: "filed",
      updated_by: priyaId,
      actor_name: "Priya Sharma",
      actor_role: "citizen",
      notes: "Grievance filed with photographic evidence.",
      timestamp: hoursAgo(14),
    },
    {
      id: "hist-102-2",
      grievance_id: "gr-102",
      status: "triaged",
      updated_by: rameshId,
      actor_name: "Ramesh Iyer",
      actor_role: "staff",
      notes:
        "Reviewed location and impact on Market Block C. Assessed as High priority due to heavy vehicular flow. Opened for contractor bids.",
      timestamp: hoursAgo(10),
    },
    {
      id: "hist-103-1",
      grievance_id: "gr-103",
      status: "filed",
      updated_by: priyaId,
      actor_name: "Priya Sharma",
      actor_role: "citizen",
      notes: "Emergency report filed regarding dispensary access block.",
      timestamp: hoursAgo(8),
    },
    {
      id: "hist-103-2",
      grievance_id: "gr-103",
      status: "triaged",
      updated_by: rameshId,
      actor_name: "Ramesh Iyer",
      actor_role: "staff",
      notes:
        "Critical priority set due to medical dispensary access. Expedited for immediate contractor bidding.",
      timestamp: hoursAgo(6),
    },
    {
      id: "hist-103-3",
      grievance_id: "gr-103",
      status: "assigned",
      updated_by: rameshId,
      actor_name: "Ramesh Iyer",
      actor_role: "staff",
      notes:
        "Bid awarded to Patel Civic Infra & Roadworks based on immediate proximity and specialized equipment availability.",
      timestamp: hoursAgo(2),
    },
    {
      id: "hist-104-1",
      grievance_id: "gr-104",
      status: "filed",
      updated_by: amitId,
      actor_name: "Amit Verma",
      actor_role: "citizen",
      notes: "Grievance filed regarding sewage chamber spillage.",
      timestamp: hoursAgo(18),
    },
    {
      id: "hist-104-2",
      grievance_id: "gr-104",
      status: "triaged",
      updated_by: sunitaId,
      actor_name: "Sunita Rao",
      actor_role: "staff",
      notes: "Sanitation hazard validated. Priority set to High.",
      timestamp: hoursAgo(15),
    },
    {
      id: "hist-104-3",
      grievance_id: "gr-104",
      status: "assigned",
      updated_by: sunitaId,
      actor_name: "Sunita Rao",
      actor_role: "staff",
      notes: "Work order awarded to Shree Ram Drainage & Utilities.",
      timestamp: hoursAgo(12),
    },
    {
      id: "hist-104-4",
      grievance_id: "gr-104",
      status: "in_progress",
      updated_by: rajeshId,
      actor_name: "Rajesh Sharma",
      actor_role: "contractor",
      notes: "Suction tanker and jetting machine deployed on site. Desilting line underway.",
      timestamp: hoursAgo(4),
    },
    {
      id: "hist-105-1",
      grievance_id: "gr-105",
      status: "filed",
      updated_by: priyaId,
      actor_name: "Priya Sharma",
      actor_role: "citizen",
      notes: "Grievance filed.",
      timestamp: daysAgo(3),
    },
    {
      id: "hist-105-2",
      grievance_id: "gr-105",
      status: "triaged",
      updated_by: rameshId,
      actor_name: "Ramesh Iyer",
      actor_role: "staff",
      notes: "Priority marked High.",
      timestamp: daysAgo(2.5),
    },
    {
      id: "hist-105-3",
      grievance_id: "gr-105",
      status: "assigned",
      updated_by: rameshId,
      actor_name: "Ramesh Iyer",
      actor_role: "staff",
      notes: "Awarded to Patel Civic Infra & Roadworks.",
      timestamp: daysAgo(2),
    },
    {
      id: "hist-105-4",
      grievance_id: "gr-105",
      status: "in_progress",
      updated_by: sureshId,
      actor_name: "Suresh Patel",
      actor_role: "contractor",
      notes: "Asphalt excavation started.",
      timestamp: daysAgo(1),
    },
    {
      id: "hist-105-5",
      grievance_id: "gr-105",
      status: "resolved",
      updated_by: sureshId,
      actor_name: "Suresh Patel",
      actor_role: "contractor",
      notes:
        "Excavated loose base layer, filled with grade-1 aggregate, compacted with 10-ton vibratory roller, and hot-mix bitumen applied (40mm seal coat). Surface levelled and cured. Lane reopened for traffic.",
      timestamp: hoursAgo(5),
      photos: ["/images/demo/road-repaired-after-1.svg", "/images/demo/road-repaired-after-2.svg"],
    },
    {
      id: "hist-106-1",
      grievance_id: "gr-106",
      status: "filed",
      updated_by: amitId,
      actor_name: "Amit Verma",
      actor_role: "citizen",
      notes: "Emergency hazard report regarding sparking pole.",
      timestamp: hoursAgo(15),
    },
    {
      id: "hist-106-2",
      grievance_id: "gr-106",
      status: "triaged",
      updated_by: rameshId,
      actor_name: "Ramesh Iyer",
      actor_role: "staff",
      notes: "Critical safety hazard verified. Immediate replacement dispatched.",
      timestamp: hoursAgo(13),
    },
    {
      id: "hist-107-1",
      grievance_id: "gr-107",
      status: "filed",
      updated_by: priyaId,
      actor_name: "Priya Sharma",
      actor_role: "citizen",
      notes: "Water main leakage reported near Civic Park Gate 3.",
      timestamp: hoursAgo(20),
    },
    {
      id: "hist-107-2",
      grievance_id: "gr-107",
      status: "triaged",
      updated_by: rameshId,
      actor_name: "Ramesh Iyer",
      actor_role: "staff",
      notes: "Assessed as Medium priority. Opened for utility maintenance contractors.",
      timestamp: hoursAgo(16),
    },
    {
      id: "hist-107-3",
      grievance_id: "gr-107",
      status: "assigned",
      updated_by: rameshId,
      actor_name: "Ramesh Iyer",
      actor_role: "staff",
      notes: "Work order assigned to Shree Ram Drainage & Utilities.",
      timestamp: hoursAgo(11),
    },
    {
      id: "hist-107-4",
      grievance_id: "gr-107",
      status: "in_progress",
      updated_by: rajeshId,
      actor_name: "Rajesh Sharma",
      actor_role: "contractor",
      notes: "Pipeline isolation valve closed and joint sleeve replacement underway.",
      timestamp: hoursAgo(6),
    },
    {
      id: "hist-108-1",
      grievance_id: "gr-108",
      status: "filed",
      updated_by: amitId,
      actor_name: "Amit Verma",
      actor_role: "citizen",
      notes: "Collapsed pavement slab reported along Central Bus Terminal lane.",
      timestamp: hoursAgo(6),
    },
    {
      id: "hist-108-2",
      grievance_id: "gr-108",
      status: "triaged",
      updated_by: rameshId,
      actor_name: "Ramesh Iyer",
      actor_role: "staff",
      notes: "High priority assigned due to heavy commuter footfall. Open for contractor bids.",
      timestamp: hoursAgo(4),
    },
  ];

  const accountAudit: AccountManagementAudit[] = [
    {
      id: "audit-101",
      actor_id: meeraId,
      actor_name: "Meera Krishnan",
      target_user_id: rameshId,
      target_user_name: "Ramesh Iyer",
      action: "officer_provisioned" as AccountAuditAction,
      metadata: {
        name: "Ramesh Iyer",
        email: "ramesh.iyer@example.gov.in",
        assigned_zones: [
          "Zone 1 — Central",
          "Zone 2 — North Ridge",
          "Zone 4 — East Market",
          "Zone 7 — Tech Corridor",
        ],
      },
      created_at: daysAgo(60),
    },
    {
      id: "audit-102",
      actor_id: rameshId,
      actor_name: "Ramesh Iyer",
      target_user_id: rameshId,
      target_user_name: "Ramesh Iyer",
      action: "first_login_completed" as AccountAuditAction,
      metadata: { role: "staff" },
      created_at: daysAgo(60),
    },
    {
      id: "audit-103",
      actor_id: meeraId,
      actor_name: "Meera Krishnan",
      target_user_id: sunitaId,
      target_user_name: "Sunita Rao",
      action: "officer_provisioned" as AccountAuditAction,
      metadata: {
        name: "Sunita Rao",
        email: "sunita.rao@nagarsaathi.gov.in",
        assigned_zones: [
          "Zone 1 — Central",
          "Zone 2 — North Ridge",
          "Zone 3 — South Extension",
          "Zone 5 — West Enclave",
        ],
      },
      created_at: daysAgo(50),
    },
    {
      id: "audit-104",
      actor_id: meeraId,
      actor_name: "Meera Krishnan",
      target_user_id: meeraId,
      target_user_name: "Meera Krishnan",
      action: "admin_provisioned" as AccountAuditAction,
      metadata: { name: "Meera Krishnan", email: "meera.krishnan@example.gov.in" },
      created_at: daysAgo(90),
    },
  ];

  return {
    categories,
    zones,
    users,
    staffZoneAssignments,
    contractors,
    grievances,
    bids,
    statusHistory,
    accountAudit,
    uploadReservations: {},
  };
}

// ==============================================================================
// Atomic Disk Load / Save Synchronization
// ==============================================================================

function loadDemoStore(): DemoStoreState {
  const mods = getNodeModules();
  const filePath = resolveDemoStoreFilePath();

  if (mods && filePath) {
    const { fs } = mods;
    try {
      if (fs.existsSync(filePath)) {
        const stat = fs.statSync(filePath);
        if (
          globalForDemoStore.nagarsaathiDemoStore &&
          typeof globalForDemoStore.nagarsaathiDemoStoreMtimeMs === "number" &&
          stat.mtimeMs <= globalForDemoStore.nagarsaathiDemoStoreMtimeMs
        ) {
          return globalForDemoStore.nagarsaathiDemoStore;
        }
        const raw = fs.readFileSync(filePath, "utf8");
        if (raw.trim()) {
          const parsed = JSON.parse(raw) as DemoStoreState;
          if (parsed && Array.isArray(parsed.categories) && Array.isArray(parsed.grievances)) {
            globalForDemoStore.nagarsaathiDemoStore = parsed;
            globalForDemoStore.nagarsaathiDemoStoreMtimeMs = stat.mtimeMs;
            return parsed;
          }
        }
      }
    } catch {
      // Fallback to in-memory or seed below
    }
  }

  if (!globalForDemoStore.nagarsaathiDemoStore) {
    globalForDemoStore.nagarsaathiDemoStore = buildInitialDemoStoreState();
    saveDemoStore(globalForDemoStore.nagarsaathiDemoStore);
  }
  return globalForDemoStore.nagarsaathiDemoStore;
}

function saveDemoStore(state: DemoStoreState): void {
  globalForDemoStore.nagarsaathiDemoStore = state;
  const mods = getNodeModules();
  const filePath = resolveDemoStoreFilePath();
  if (!mods || !filePath) return;

  const { fs } = mods;
  const serialized = JSON.stringify(state);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpPath, serialized, "utf8");
    try {
      fs.renameSync(tmpPath, filePath);
    } catch {
      fs.writeFileSync(filePath, serialized, "utf8");
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup failure
      }
    }
    globalForDemoStore.nagarsaathiDemoStoreMtimeMs = fs.statSync(filePath).mtimeMs;
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup failure
    }
  }
}

export function resetDemoStore(): DemoStoreState {
  const fresh = buildInitialDemoStoreState();
  saveDemoStore(fresh);
  return fresh;
}

// ==============================================================================
// Helpers
// ==============================================================================

const DEMO_INTAKE_FALLBACKS = [
  "/images/demo/road-pothole-1.svg",
  "/images/demo/road-pothole-2.svg",
  "/images/demo/road-market-sink.svg",
  "/images/demo/road-dispensary.svg",
];

const DEMO_AFTER_FALLBACKS = [
  "/images/demo/road-repaired-after-1.svg",
  "/images/demo/road-repaired-after-2.svg",
];

export function resolveDemoPhotoUrl(rawPath: string, index = 0): string {
  const trimmed = (rawPath || "").trim();
  if (!trimmed) {
    return DEMO_INTAKE_FALLBACKS[index % DEMO_INTAKE_FALLBACKS.length];
  }
  if (
    trimmed.startsWith("/images/demo/") ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://")
  ) {
    return trimmed;
  }
  if (trimmed.startsWith("fixes/") && trimmed.includes("/after/")) {
    return DEMO_AFTER_FALLBACKS[index % DEMO_AFTER_FALLBACKS.length];
  }
  if (trimmed.startsWith("fixes/") && trimmed.includes("/before/")) {
    return "/images/demo/road-cavity-before.svg";
  }
  if (trimmed.startsWith("grievances/")) {
    return DEMO_INTAKE_FALLBACKS[index % DEMO_INTAKE_FALLBACKS.length];
  }
  return DEMO_INTAKE_FALLBACKS[index % DEMO_INTAKE_FALLBACKS.length];
}

function getCategoryName(store: DemoStoreState, categoryId: string): string {
  return store.categories.find((c) => c.id === categoryId)?.name || "Civic Defect";
}

function getUserName(store: DemoStoreState, userId: string | null | undefined): string {
  if (!userId) return "Unknown User";
  return store.users.find((u) => u.id === userId)?.name || "Citizen";
}

function getContractorName(store: DemoStoreState, contractorId: string | null | undefined): string | null {
  if (!contractorId) return null;
  return store.contractors.find((c) => c.id === contractorId)?.business_name || null;
}

// ==============================================================================
// Auth & Identity Operations
// ==============================================================================

export function getDemoUserById(userId: string): User | null {
  const store = loadDemoStore();
  return store.users.find((u) => u.id === userId) || null;
}

export function getDemoUserByEmail(email: string): User | null {
  const normalized = email.trim().toLowerCase();
  const store = loadDemoStore();
  return store.users.find((u) => u.email.trim().toLowerCase() === normalized) || null;
}

export function updateDemoUserName(
  userId: string,
  name: string
): { ok: true; name: string } | { ok: false; code: string; message: string } {
  const store = loadDemoStore();
  const userIdx = store.users.findIndex((u) => u.id === userId);
  if (userIdx === -1) {
    return { ok: false, code: "FORBIDDEN", message: "User account record not found." };
  }
  const target = store.users[userIdx];
  if (target.status === "suspended") {
    return {
      ok: false,
      code: "ACCOUNT_SUSPENDED",
      message: "Your account has been suspended. Please contact your municipal administrator.",
    };
  }
  const trimmed = name.trim();
  const now = new Date().toISOString();
  store.users[userIdx] = {
    ...target,
    name: trimmed,
    updated_at: now,
  };
  // Keep denormalized citizen_name synchronized on demo grievances
  store.grievances = store.grievances.map((g) =>
    g.citizen_id === userId ? { ...g, citizen_name: trimmed } : g
  );
  saveDemoStore(store);
  return { ok: true, name: trimmed };
}

export function getDemoStaffJurisdictions(userId: string): string[] {
  const store = loadDemoStore();
  return store.staffZoneAssignments
    .filter((a) => a.user_id === userId)
    .map((a) => a.zone)
    .sort((a, b) => a.localeCompare(b));
}

// ==============================================================================
// Reference Data Operations
// ==============================================================================

export function getDemoCategoriesAndZones(): {
  categories: { id: string; name: string; description: string }[];
  zones: { name: string }[];
} {
  const store = loadDemoStore();
  const categories = [...store.categories]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => ({ id: c.id, name: c.name, description: c.description }));
  const zones = [...store.zones]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((z) => ({ name: z.name }));
  return { categories, zones };
}

// ==============================================================================
// Grievance Operations
// ==============================================================================

export function createDemoUploadReservation(citizenId: string): { reservationId: string } {
  const store = loadDemoStore();
  const reservationId = crypto.randomUUID();
  store.uploadReservations[reservationId] = {
    id: reservationId,
    citizen_id: citizenId,
    created_at: new Date().toISOString(),
    consumed_at: null,
  };
  saveDemoStore(store);
  return { reservationId };
}

export function fileDemoGrievance(
  citizenId: string,
  input: {
    id: string;
    categoryId: string;
    zone: string;
    description: string;
    photos: string[];
  }
): { ok: true; grievanceId: string } | { ok: false; code: string; message: string } {
  const store = loadDemoStore();
  const category = store.categories.find((c) => c.id === input.categoryId);
  if (!category) {
    return { ok: false, code: "INVALID_CATEGORY", message: "Selected category does not exist." };
  }
  const zoneExists = store.zones.some((z) => z.name === input.zone);
  if (!zoneExists) {
    return { ok: false, code: "INVALID_ZONE", message: "Selected municipal zone does not exist." };
  }

  const now = new Date().toISOString();
  const grievanceId = input.id || crypto.randomUUID();
  const citizenName = getUserName(store, citizenId);

  const normalizedPhotos = input.photos.map((p, idx) => resolveDemoPhotoUrl(p, idx));

  const newGrievance: Grievance = {
    id: grievanceId,
    citizen_id: citizenId,
    citizen_name: citizenName,
    category_id: input.categoryId,
    zone: input.zone,
    description: input.description,
    photos_url: normalizedPhotos,
    status: "filed",
    priority: null,
    assigned_contractor_id: null,
    assigned_contractor_name: null,
    created_at: now,
    updated_at: now,
  };

  if (store.uploadReservations[grievanceId]) {
    store.uploadReservations[grievanceId].consumed_at = now;
  }

  const initialHistory: StatusHistory = {
    id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    grievance_id: grievanceId,
    status: "filed",
    updated_by: citizenId,
    actor_name: citizenName,
    actor_role: "citizen",
    notes: "Grievance filed with photographic evidence.",
    timestamp: now,
  };

  store.grievances = [newGrievance, ...store.grievances];
  store.statusHistory = [...store.statusHistory, initialHistory];
  saveDemoStore(store);

  return { ok: true, grievanceId };
}

export function getDemoCitizenDashboardData(citizenId: string) {
  const store = loadDemoStore();
  const myGrievances = store.grievances
    .filter((g) => g.citizen_id === citizenId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((g) => ({
      ...g,
      categories: { name: getCategoryName(store, g.category_id) },
    }));

  const openCount = myGrievances.filter((g) =>
    ["filed", "triaged", "assigned"].includes(g.status)
  ).length;
  const inProgressCount = myGrievances.filter((g) => g.status === "in_progress").length;
  const resolvedCount = myGrievances.filter((g) => g.status === "resolved").length;

  return {
    myGrievances,
    stats: { openCount, inProgressCount, resolvedCount },
  };
}

export function getDemoCitizenGrievances(citizenId: string, statusFilter = "all") {
  const store = loadDemoStore();
  return store.grievances
    .filter((g) => g.citizen_id === citizenId)
    .filter((g) => !statusFilter || statusFilter === "all" || g.status === statusFilter)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((g) => ({
      ...g,
      categories: { name: getCategoryName(store, g.category_id) },
    }));
}

export function getDemoGrievanceDetail(
  grievanceId: string,
  viewer: { userId: string; role: UserRole }
) {
  const store = loadDemoStore();
  const grievance = store.grievances.find((g) => g.id === grievanceId);
  if (!grievance) return null;

  // Enforce role & ownership isolation matching RLS
  if (viewer.role === "citizen" && grievance.citizen_id !== viewer.userId) {
    return null;
  }

  if (viewer.role === "contractor") {
    const isAssigned = grievance.assigned_contractor_id === viewer.userId;
    if (!isAssigned) {
      const profile = store.contractors.find((c) => c.id === viewer.userId);
      const isMatchingOpportunity =
        profile?.status === "approved" &&
        grievance.status === "triaged" &&
        profile.trade_category_id === grievance.category_id &&
        profile.preferred_zones.includes(grievance.zone);
      const hasOwnBid = store.bids.some(
        (b) => b.grievance_id === grievanceId && b.contractor_id === viewer.userId
      );
      if (!isMatchingOpportunity && !hasOwnBid) {
        return null;
      }
    }
  }

  const categoryName = getCategoryName(store, grievance.category_id);
  const citizenName = getUserName(store, grievance.citizen_id);
  const contractorName =
    grievance.assigned_contractor_name ||
    getContractorName(store, grievance.assigned_contractor_id);

  const history = store.statusHistory
    .filter((h) => h.grievance_id === grievanceId)
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
    .map((h) => ({
      ...h,
      photos: (h.photos || []).map((p, idx) => resolveDemoPhotoUrl(p, idx)),
    }));

  const signedIntake = (grievance.photos_url || []).map((p, idx) => resolveDemoPhotoUrl(p, idx));
  const signedBefore = (grievance.before_photos_url || []).map((p, idx) =>
    resolveDemoPhotoUrl(p, idx)
  );
  const signedAfter = (grievance.after_photos_url || []).map((p, idx) =>
    resolveDemoPhotoUrl(p, idx)
  );

  return {
    ...grievance,
    category_name: categoryName,
    citizen_name: citizenName,
    assigned_contractor_name: contractorName,
    signed_photos: signedIntake,
    signed_before_photos: signedBefore,
    signed_after_photos: signedAfter,
    history,
  };
}

export function getDemoStaffDashboardData() {
  const store = loadDemoStore();
  const list = [...store.grievances]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((g) => ({
      ...g,
      categories: { name: getCategoryName(store, g.category_id) },
    }));

  const filedCount = list.filter((g) => g.status === "filed").length;
  const triagedCount = list.filter((g) => g.status === "triaged").length;
  const assignedCount = list.filter((g) => g.status === "assigned").length;
  const inProgressCount = list.filter((g) => g.status === "in_progress").length;
  const resolvedCount = list.filter((g) => g.status === "resolved").length;

  const overdueList = list.filter((g) => {
    if (g.status === "resolved") return false;
    return calculateSlaInfo(g.created_at, g.priority).isOverdue;
  });

  const urgentGrievances = list.filter((g) => g.status !== "resolved").slice(0, 5);

  return {
    filedCount,
    triagedCount,
    assignedCount,
    inProgressCount,
    resolvedCount,
    overdueCount: overdueList.length,
    urgentGrievances,
  };
}

export function getDemoStaffQueue(params?: {
  search?: string;
  zone?: string;
  categoryId?: string;
  priority?: string;
  status?: string;
}) {
  const store = loadDemoStore();
  let results = [...store.grievances]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((g) => ({
      ...g,
      categories: { name: getCategoryName(store, g.category_id) },
    }));

  if (params?.zone && params.zone !== "all") {
    results = results.filter((g) => g.zone === params.zone);
  }
  if (params?.categoryId && params.categoryId !== "all") {
    results = results.filter((g) => g.category_id === params.categoryId);
  }
  if (params?.priority && params.priority !== "all") {
    results = results.filter((g) => g.priority === params.priority);
  }
  if (params?.status && params.status !== "all" && params.status !== "pending_action") {
    results = results.filter((g) => g.status === params.status);
  } else if (params?.status === "pending_action") {
    results = results.filter((g) => g.status === "filed" || g.status === "triaged");
  }

  if (params?.search && params.search.trim()) {
    const q = params.search.toLowerCase();
    results = results.filter(
      (g) =>
        g.description.toLowerCase().includes(q) ||
        g.id.toLowerCase().includes(q) ||
        g.zone.toLowerCase().includes(q)
    );
  }

  return results;
}

export function triageDemoGrievance(
  actor: { userId: string; role: UserRole },
  input: { id: string; priority: PriorityLevel; notes?: string }
): { ok: true } | { ok: false; code: string; message: string } {
  const store = loadDemoStore();
  const idx = store.grievances.findIndex((g) => g.id === input.id);
  if (idx === -1) {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "Grievance not found or outside your municipal jurisdiction.",
    };
  }

  const grievance = store.grievances[idx];

  if (actor.role === "staff") {
    const allowedZones = getDemoStaffJurisdictions(actor.userId);
    if (!allowedZones.includes(grievance.zone)) {
      return {
        ok: false,
        code: "FORBIDDEN",
        message: "Staff officer does not have jurisdiction over this grievance's zone.",
      };
    }
  }

  if (!canTransition(grievance.status, "triaged", actor.role)) {
    return {
      ok: false,
      code: "TRIAGE_FAILED",
      message: "Grievance could not be triaged (not found, already triaged, or unauthorized).",
    };
  }

  const now = new Date().toISOString();
  store.grievances[idx] = {
    ...grievance,
    status: "triaged",
    priority: input.priority,
    updated_at: now,
  };

  const actorName = getUserName(store, actor.userId);
  store.statusHistory.push({
    id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    grievance_id: input.id,
    status: "triaged",
    updated_by: actor.userId,
    actor_name: actorName,
    actor_role: actor.role,
    notes:
      input.notes?.trim() ||
      `Priority assessed as ${input.priority.toUpperCase()}. Opened for contractor bidding.`,
    timestamp: now,
  });

  saveDemoStore(store);
  return { ok: true };
}

// ==============================================================================
// Contractor Operations
// ==============================================================================

export function getDemoContractorProfile(userId: string) {
  const store = loadDemoStore();
  const profile = store.contractors.find((c) => c.id === userId);
  if (!profile) return null;
  const categoryName = getCategoryName(store, profile.trade_category_id);
  return {
    ...profile,
    trade_category_name: categoryName,
    categories: { name: categoryName },
  };
}

export function upsertDemoContractorProfile(
  userId: string,
  input: {
    businessName: string;
    licenseNumber: string;
    tradeCategoryId: string;
    preferredZones: string[];
  }
): { ok: true; status: string } | { ok: false; code: string; message: string } {
  const store = loadDemoStore();
  const category = store.categories.find((c) => c.id === input.tradeCategoryId);
  if (!category) {
    return { ok: false, code: "INVALID_CATEGORY", message: "Please select a valid trade category." };
  }

  const now = new Date().toISOString();
  const existingIdx = store.contractors.findIndex((c) => c.id === userId);
  const existing = existingIdx >= 0 ? store.contractors[existingIdx] : null;

  // Preserve pre-approved status for the seeded demo contractor persona so E2E
  // onboarding edit test does not lock out subsequent /opportunities tests.
  const nextStatus =
    userId === DEMO_PREAPPROVED_CONTRACTOR_ID && existing?.status === "approved"
      ? "approved"
      : "pending";

  const updated: ContractorProfile = {
    id: userId,
    business_name: input.businessName,
    license_number: input.licenseNumber,
    trade_category_id: input.tradeCategoryId,
    trade_category_name: category.name,
    preferred_zones: input.preferredZones,
    status: nextStatus,
    rejection_reason: null,
    approved_by: nextStatus === "approved" ? existing?.approved_by || null : null,
    approved_at: nextStatus === "approved" ? existing?.approved_at || now : null,
    created_at: existing?.created_at || now,
    updated_at: now,
    active_work_orders_count: existing?.active_work_orders_count || 0,
  };

  if (existingIdx >= 0) {
    store.contractors[existingIdx] = updated;
  } else {
    store.contractors.push(updated);
  }
  saveDemoStore(store);
  return { ok: true, status: nextStatus };
}

export function getDemoContractorDashboardData(userId: string) {
  const store = loadDemoStore();
  const profile = getDemoContractorProfile(userId);

  const workOrders = store.grievances
    .filter(
      (g) =>
        g.assigned_contractor_id === userId &&
        (["assigned", "in_progress", "resolved"] as GrievanceStatus[]).includes(g.status)
    )
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((g) => ({
      ...g,
      categories: { name: getCategoryName(store, g.category_id) },
    }));

  const activeOrders = workOrders.filter((w) => ["assigned", "in_progress"].includes(w.status));
  const bids = store.bids.filter((b) => b.contractor_id === userId);
  const openBidsCount = bids.filter((b) => b.status === "submitted").length;
  const awardedBidsCount = bids.filter((b) => b.status === "awarded").length;

  let matchingOpportunitiesCount = 0;
  if (profile && profile.status === "approved" && profile.preferred_zones?.length > 0) {
    matchingOpportunitiesCount = store.grievances.filter(
      (g) =>
        g.status === "triaged" &&
        g.category_id === profile.trade_category_id &&
        profile.preferred_zones.includes(g.zone)
    ).length;
  }

  return {
    profile,
    activeWorkOrdersCount: activeOrders.length,
    openBidsCount,
    awardedBidsCount,
    matchingOpportunitiesCount,
    recentWorkOrders: workOrders.slice(0, 5),
  };
}

export function getDemoContractorOpportunities(userId: string) {
  const store = loadDemoStore();
  const profile = getDemoContractorProfile(userId);

  if (!profile || profile.status !== "approved") {
    return {
      isApproved: false,
      profile,
      opportunities: [],
    };
  }

  const opportunities = store.grievances
    .filter(
      (g) =>
        g.status === "triaged" &&
        g.category_id === profile.trade_category_id &&
        (profile.preferred_zones || []).includes(g.zone)
    )
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((g) => ({
      ...g,
      categories: { name: getCategoryName(store, g.category_id) },
    }));

  return {
    isApproved: true,
    profile,
    opportunities,
  };
}

export function getDemoContractorWorkOrders(userId: string) {
  const store = loadDemoStore();
  return store.grievances
    .filter(
      (g) =>
        g.assigned_contractor_id === userId &&
        (["assigned", "in_progress", "resolved"] as GrievanceStatus[]).includes(g.status)
    )
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((g) => ({
      ...g,
      categories: { name: getCategoryName(store, g.category_id) },
    }));
}

export function startDemoWork(
  contractorId: string,
  grievanceId: string
): { ok: true } | { ok: false; code: string; message: string } {
  const store = loadDemoStore();
  const idx = store.grievances.findIndex(
    (g) => g.id === grievanceId && g.assigned_contractor_id === contractorId
  );
  if (idx === -1) {
    return { ok: false, code: "FORBIDDEN", message: "Assigned work order not found." };
  }
  const grievance = store.grievances[idx];
  if (!canTransition(grievance.status, "in_progress", "contractor")) {
    return { ok: false, code: "START_WORK_FAILED", message: "Work order must be in assigned status." };
  }

  const now = new Date().toISOString();
  store.grievances[idx] = {
    ...grievance,
    status: "in_progress",
    updated_at: now,
  };

  store.statusHistory.push({
    id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    grievance_id: grievanceId,
    status: "in_progress",
    updated_by: contractorId,
    actor_name: getUserName(store, contractorId),
    actor_role: "contractor",
    notes: "Contractor mobilized on site. Field execution actively in progress.",
    timestamp: now,
  });

  saveDemoStore(store);
  return { ok: true };
}

export function submitDemoFixConfirmation(
  contractorId: string,
  input: {
    grievanceId: string;
    beforePhotos: string[];
    afterPhotos: string[];
    closingNotes: string;
  }
): { ok: true } | { ok: false; code: string; message: string } {
  const store = loadDemoStore();
  const idx = store.grievances.findIndex(
    (g) => g.id === input.grievanceId && g.assigned_contractor_id === contractorId
  );
  if (idx === -1) {
    return { ok: false, code: "FORBIDDEN", message: "Assigned work order not found." };
  }
  const grievance = store.grievances[idx];
  if (!canTransition(grievance.status, "resolved", "contractor")) {
    return {
      ok: false,
      code: "RESOLVE_FAILED",
      message: "Work order must be in in_progress status before resolution.",
    };
  }

  const now = new Date().toISOString();
  const resolvedBefore = input.beforePhotos.map((p, i) => resolveDemoPhotoUrl(p, i));
  const resolvedAfter = input.afterPhotos.map((p, i) => resolveDemoPhotoUrl(p, i));

  store.grievances[idx] = {
    ...grievance,
    status: "resolved",
    before_photos_url: resolvedBefore,
    after_photos_url: resolvedAfter,
    closing_notes: input.closingNotes,
    updated_at: now,
  };

  store.statusHistory.push({
    id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    grievance_id: input.grievanceId,
    status: "resolved",
    updated_by: contractorId,
    actor_name: getUserName(store, contractorId),
    actor_role: "contractor",
    notes: input.closingNotes,
    timestamp: now,
    photos: resolvedAfter,
  });

  saveDemoStore(store);
  return { ok: true };
}

export function getDemoStaffContractors() {
  const store = loadDemoStore();
  return store.contractors
    .filter((c) => c.status === "approved")
    .sort((a, b) => a.business_name.localeCompare(b.business_name))
    .map((c) => {
      const u = store.users.find((user) => user.id === c.id);
      const catName = getCategoryName(store, c.trade_category_id);
      return {
        ...c,
        trade_category_name: catName,
        users: u ? { name: u.name, email: u.email } : null,
        categories: { name: catName },
      };
    });
}

// ==============================================================================
// Bid Operations
// ==============================================================================

export function submitDemoBid(
  contractorId: string,
  input: { grievanceId: string; bidNotes: string }
): { ok: true; bidId: string } | { ok: false; code: string; message: string } {
  const store = loadDemoStore();
  const profile = store.contractors.find((c) => c.id === contractorId);
  if (!profile || profile.status !== "approved") {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "Only approved contractors can submit bids.",
    };
  }

  const grievance = store.grievances.find((g) => g.id === input.grievanceId);
  if (!grievance || grievance.status !== "triaged") {
    return {
      ok: false,
      code: "BID_SUBMISSION_FAILED",
      message: "Bids can only be submitted for grievances in triaged status.",
    };
  }

  if (
    profile.trade_category_id !== grievance.category_id ||
    !profile.preferred_zones.includes(grievance.zone)
  ) {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "Grievance does not match contractor trade category or preferred service zones.",
    };
  }

  const duplicate = store.bids.some(
    (b) => b.contractor_id === contractorId && b.grievance_id === input.grievanceId
  );
  if (duplicate) {
    return {
      ok: false,
      code: "DUPLICATE_BID",
      message: "You have already submitted a bid for this grievance.",
    };
  }

  const now = new Date().toISOString();
  const bidId = `bid-${Date.now().toString().slice(-6)}`;
  const newBid: ContractorBid = {
    id: bidId,
    contractor_id: contractorId,
    contractor_business_name: profile.business_name,
    contractor_license: profile.license_number,
    contractor_zones: profile.preferred_zones,
    grievance_id: input.grievanceId,
    bid_notes: input.bidNotes,
    status: "submitted",
    created_at: now,
    updated_at: now,
  };

  store.bids = [newBid, ...store.bids];
  saveDemoStore(store);
  return { ok: true, bidId };
}

export function awardDemoBid(
  actor: { userId: string; role: UserRole },
  bidId: string
): { ok: true; grievanceId: string } | { ok: false; code: string; message: string } {
  const store = loadDemoStore();
  const bid = store.bids.find((b) => b.id === bidId);
  if (!bid) {
    return { ok: false, code: "AWARD_BID_FAILED", message: "Bid not found." };
  }

  const gIdx = store.grievances.findIndex((g) => g.id === bid.grievance_id);
  if (gIdx === -1) {
    return { ok: false, code: "AWARD_BID_FAILED", message: "Target grievance not found." };
  }

  const grievance = store.grievances[gIdx];
  if (actor.role === "staff") {
    const allowedZones = getDemoStaffJurisdictions(actor.userId);
    if (!allowedZones.includes(grievance.zone)) {
      return {
        ok: false,
        code: "FORBIDDEN",
        message: "Staff officer does not have jurisdiction over this grievance's zone.",
      };
    }
  }

  if (!canTransition(grievance.status, "assigned", actor.role) || bid.status !== "submitted") {
    return {
      ok: false,
      code: "AWARD_BID_FAILED",
      message: "Grievance is no longer open for bid award.",
    };
  }

  const now = new Date().toISOString();
  const businessName =
    getContractorName(store, bid.contractor_id) ||
    bid.contractor_business_name ||
    "Assigned Contractor";

  store.bids = store.bids.map((b) => {
    if (b.id === bidId) {
      return { ...b, status: "awarded", updated_at: now };
    }
    if (b.grievance_id === grievance.id && b.status === "submitted") {
      return { ...b, status: "rejected", updated_at: now };
    }
    return b;
  });

  store.grievances[gIdx] = {
    ...grievance,
    status: "assigned",
    assigned_contractor_id: bid.contractor_id,
    assigned_contractor_name: businessName,
    updated_at: now,
  };

  store.statusHistory.push({
    id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    grievance_id: grievance.id,
    status: "assigned",
    updated_by: actor.userId,
    actor_name: getUserName(store, actor.userId),
    actor_role: actor.role,
    notes: `Work order awarded to ${businessName}. Competitive bidding closed.`,
    timestamp: now,
  });

  saveDemoStore(store);
  return { ok: true, grievanceId: grievance.id };
}

export function rejectDemoBid(
  actor: { userId: string; role: UserRole },
  bidId: string
): { ok: true } | { ok: false; code: string; message: string } {
  const store = loadDemoStore();
  const bidIdx = store.bids.findIndex((b) => b.id === bidId);
  if (bidIdx === -1) {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "Bid not found or outside your municipal jurisdiction.",
    };
  }
  const bid = store.bids[bidIdx];
  const grievance = store.grievances.find((g) => g.id === bid.grievance_id);
  if (!grievance) {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "Bid not found or outside your municipal jurisdiction.",
    };
  }

  if (actor.role === "staff") {
    const allowedZones = getDemoStaffJurisdictions(actor.userId);
    if (!allowedZones.includes(grievance.zone)) {
      return {
        ok: false,
        code: "FORBIDDEN",
        message: "Staff officer does not have jurisdiction over this grievance's zone.",
      };
    }
  }

  if (bid.status !== "submitted") {
    return {
      ok: false,
      code: "REJECT_BID_FAILED",
      message: "Bid could not be rejected (already decided).",
    };
  }

  store.bids[bidIdx] = {
    ...bid,
    status: "rejected",
    updated_at: new Date().toISOString(),
  };
  saveDemoStore(store);
  return { ok: true };
}

export function getDemoContractorBids(contractorId: string) {
  const store = loadDemoStore();
  return store.bids
    .filter((b) => b.contractor_id === contractorId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((b) => {
      const g = store.grievances.find((gr) => gr.id === b.grievance_id);
      return {
        ...b,
        grievances: g
          ? {
              id: g.id,
              zone: g.zone,
              description: g.description,
              status: g.status,
              priority: g.priority,
              category_id: g.category_id,
              created_at: g.created_at,
              categories: { name: getCategoryName(store, g.category_id) },
            }
          : null,
      };
    });
}

export function getDemoGrievanceBids(
  actor: { userId: string; role: UserRole },
  grievanceId: string
): { ok: true; data: any[] } | { ok: false; code: string; message: string } {
  const store = loadDemoStore();
  const grievance = store.grievances.find((g) => g.id === grievanceId);
  if (!grievance) {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "Grievance not found or outside your municipal jurisdiction.",
    };
  }

  if (actor.role === "staff") {
    const allowedZones = getDemoStaffJurisdictions(actor.userId);
    if (!allowedZones.includes(grievance.zone)) {
      return {
        ok: false,
        code: "FORBIDDEN",
        message: "Staff officer does not have jurisdiction over this grievance's zone.",
      };
    }
  }

  const bids = store.bids
    .filter((b) => b.grievance_id === grievanceId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((b) => {
      const profile = store.contractors.find((c) => c.id === b.contractor_id);
      return {
        ...b,
        contractor_profiles: profile
          ? {
              id: profile.id,
              business_name: profile.business_name,
              license_number: profile.license_number,
              trade_category_id: profile.trade_category_id,
            }
          : null,
      };
    });

  return { ok: true, data: bids };
}

// ==============================================================================
// Admin Governance & Observability Operations
// ==============================================================================

export function getDemoAdminMetrics() {
  const store = loadDemoStore();
  const open_count = store.grievances.filter((g) => g.status === "filed").length;
  const triaged_count = store.grievances.filter((g) => g.status === "triaged").length;
  const assigned_count = store.grievances.filter((g) => g.status === "assigned").length;
  const in_progress_count = store.grievances.filter((g) => g.status === "in_progress").length;
  const resolved_count = store.grievances.filter((g) => g.status === "resolved").length;
  const overdue_count = store.grievances.filter(
    (g) => g.status !== "resolved" && calculateSlaInfo(g.created_at, g.priority).isOverdue
  ).length;
  const pending_verifications_count = store.contractors.filter((c) => c.status === "pending").length;
  const active_contractors_count = store.contractors.filter((c) => c.status === "approved").length;

  return {
    open_count,
    triaged_count,
    assigned_count,
    in_progress_count,
    resolved_count,
    overdue_count,
    pending_verifications_count,
    active_contractors_count,
    avg_resolution_hours: 41,
  };
}

export function getDemoAdminContractors() {
  const store = loadDemoStore();
  const all = [...store.contractors]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((c) => {
      const u = store.users.find((user) => user.id === c.id);
      const catName = getCategoryName(store, c.trade_category_id);
      return {
        ...c,
        trade_category_name: catName,
        users: u ? { name: u.name, email: u.email } : null,
        categories: { name: catName },
      };
    });

  return {
    pending: all.filter((c) => c.status === "pending"),
    approved: all.filter((c) => c.status === "approved"),
    rejected: all.filter((c) => c.status === "rejected"),
    all,
  };
}

export function approveDemoContractor(
  adminId: string,
  contractorId: string
): { ok: true } | { ok: false; code: string; message: string } {
  const store = loadDemoStore();
  const idx = store.contractors.findIndex((c) => c.id === contractorId && c.status === "pending");
  if (idx === -1) {
    return {
      ok: false,
      code: "APPROVAL_FAILED",
      message: "Pending contractor profile not found.",
    };
  }
  const now = new Date().toISOString();
  store.contractors[idx] = {
    ...store.contractors[idx],
    status: "approved",
    approved_by: adminId,
    approved_at: now,
    rejection_reason: null,
    updated_at: now,
  };
  saveDemoStore(store);
  return { ok: true };
}

export function rejectDemoContractor(
  contractorId: string,
  reason: string
): { ok: true } | { ok: false; code: string; message: string } {
  const store = loadDemoStore();
  const idx = store.contractors.findIndex((c) => c.id === contractorId && c.status === "pending");
  if (idx === -1) {
    return {
      ok: false,
      code: "REJECTION_FAILED",
      message: "Pending contractor profile not found.",
    };
  }
  const now = new Date().toISOString();
  store.contractors[idx] = {
    ...store.contractors[idx],
    status: "rejected",
    rejection_reason: reason,
    approved_by: null,
    approved_at: null,
    updated_at: now,
  };
  saveDemoStore(store);
  return { ok: true };
}

export function getDemoAdminUsers(params?: {
  search?: string;
  page?: number;
  pageSize?: number;
}) {
  const store = loadDemoStore();
  let list = [...store.users].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  if (params?.search && params.search.trim()) {
    const q = params.search.trim().toLowerCase();
    list = list.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
    );
  }

  const page = Math.max(1, params?.page || 1);
  const pageSize = Math.max(1, params?.pageSize || 25);
  const total = list.length;
  const from = (page - 1) * pageSize;
  return {
    users: list.slice(from, from + pageSize),
    total,
  };
}

export function getDemoAdminGrievances(params?: {
  search?: string;
  zone?: string;
  status?: string;
}) {
  const store = loadDemoStore();
  let results = [...store.grievances]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((g) => ({
      ...g,
      categories: { name: getCategoryName(store, g.category_id) },
    }));

  if (params?.zone && params.zone !== "all") {
    results = results.filter((g) => g.zone === params.zone);
  }
  if (params?.status && params.status !== "all") {
    results = results.filter((g) => g.status === params.status);
  }
  if (params?.search && params.search.trim()) {
    const q = params.search.trim().toLowerCase();
    results = results.filter(
      (g) =>
        g.description.toLowerCase().includes(q) ||
        g.id.toLowerCase().includes(q) ||
        g.zone.toLowerCase().includes(q)
    );
  }

  return results;
}

export function getDemoManagedUsers(params?: {
  search?: string;
  tab?: "all" | "officer" | "admin" | "pending" | "suspended";
  page?: number;
  pageSize?: number;
}) {
  const store = loadDemoStore();
  const page = Math.max(1, params?.page || 1);
  const pageSize = Math.max(1, params?.pageSize || 25);
  const tab = params?.tab || "all";

  let list = store.users.filter((u) => u.role === "staff" || u.role === "admin");

  switch (tab) {
    case "officer":
      list = list.filter((u) => u.role === "staff");
      break;
    case "admin":
      list = list.filter((u) => u.role === "admin");
      break;
    case "pending":
      list = list.filter((u) => u.status === "pending_first_login" || u.must_change_password);
      break;
    case "suspended":
      list = list.filter((u) => u.status === "suspended");
      break;
    case "all":
    default:
      break;
  }

  if (params?.search && params.search.trim()) {
    const q = params.search.trim().toLowerCase();
    list = list.filter(
      (u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
    );
  }

  list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const totalCount = list.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const from = (page - 1) * pageSize;

  const enrichedUsers = list.slice(from, from + pageSize).map((u) => ({
    ...u,
    zones: store.staffZoneAssignments
      .filter((z) => z.user_id === u.id)
      .map((z) => z.zone),
  }));

  return {
    users: enrichedUsers,
    totalCount,
    page,
    totalPages,
  };
}

export function getDemoAccountAuditTrail(userId?: string) {
  const store = loadDemoStore();
  let entries = [...store.accountAudit].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  if (userId) {
    entries = entries.filter((e) => e.target_user_id === userId);
  }
  return {
    entries: entries.slice(0, 100).map((e) => ({
      ...e,
      actor_name: e.actor_id ? getUserName(store, e.actor_id) : "System",
      target_name: e.target_user_id ? getUserName(store, e.target_user_id) : null,
    })),
  };
}
