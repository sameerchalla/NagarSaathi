export type UserRole = "citizen" | "staff" | "contractor" | "admin";

export type AccountStatus = "active" | "pending_first_login" | "suspended";

export type AccountAuditAction =
  | "officer_provisioned"
  | "admin_provisioned"
  | "account_suspended"
  | "account_reactivated"
  | "temporary_password_generated"
  | "temporary_password_reset"
  | "first_login_completed"
  | "zone_assigned"
  | "zone_removed"
  | "profile_updated";

export type GrievanceStatus = "filed" | "triaged" | "assigned" | "in_progress" | "resolved";

export type PriorityLevel = "low" | "medium" | "high" | "critical";

export type ProfileStatus = "pending" | "approved" | "rejected";

export type BidStatus = "submitted" | "awarded" | "rejected";

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status?: AccountStatus;
  must_change_password?: boolean;
  suspended_at?: string | null;
  suspended_by?: string | null;
  first_login_at?: string | null;
  confirmed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StaffZoneAssignment {
  user_id: string;
  zone: string;
  assigned_by: string | null;
  assigned_at: string;
}

export interface AccountManagementAudit {
  id: string;
  actor_id: string | null;
  actor_name?: string | null;
  target_user_id: string | null;
  target_user_name?: string | null;
  action: AccountAuditAction;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface Category {
  id: string;
  name: string;
  description: string;
}

export interface Zone {
  name: string;
}

export interface Grievance {
  id: string;
  citizen_id: string;
  citizen_name?: string;
  category_id: string;
  zone: string;
  description: string;
  photos_url: string[];
  status: GrievanceStatus;
  priority: PriorityLevel | null;
  assigned_contractor_id: string | null;
  assigned_contractor_name?: string | null;
  created_at: string;
  updated_at: string;
  // Resolution details when resolved
  before_photos_url?: string[];
  after_photos_url?: string[];
  closing_notes?: string;
}

export interface ContractorProfile {
  id: string;
  business_name: string;
  license_number: string;
  trade_category_id: string;
  trade_category_name?: string;
  preferred_zones: string[];
  status: ProfileStatus;
  rejection_reason: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
  active_work_orders_count?: number;
}

export interface ContractorBid {
  id: string;
  contractor_id: string;
  contractor_business_name?: string;
  contractor_license?: string;
  contractor_zones?: string[];
  grievance_id: string;
  bid_notes: string;
  status: BidStatus;
  created_at: string;
  updated_at: string;
}

export interface StatusHistory {
  id: string;
  grievance_id: string;
  status: GrievanceStatus;
  updated_by: string;
  actor_name?: string;
  actor_role: UserRole;
  notes: string;
  timestamp: string;
  photos?: string[];
}

export interface PlatformMetrics {
  filed_count: number;
  triaged_count: number;
  assigned_count: number;
  in_progress_count: number;
  resolved_count: number;
  avg_resolution_hours: number;
  overdue_count: number;
  contractor_response_rate: number;
  pending_verifications_count: number;
  oldest_pending_days: number;
}
