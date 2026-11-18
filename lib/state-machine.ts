import { GrievanceStatus, UserRole } from "@/types/domain";

export const LIFECYCLE_ORDER: GrievanceStatus[] = [
  "filed",
  "triaged",
  "assigned",
  "in_progress",
  "resolved",
];

export function getStatusIndex(status: GrievanceStatus): number {
  return LIFECYCLE_ORDER.indexOf(status);
}

export function canTransition(
  currentStatus: GrievanceStatus,
  targetStatus: GrievanceStatus,
  role: UserRole
): boolean {
  const currentIndex = getStatusIndex(currentStatus);
  const targetIndex = getStatusIndex(targetStatus);

  // Transitions are strictly forward-only and strictly step-by-step (+1)
  if (targetIndex !== currentIndex + 1) {
    return false;
  }

  // Role authority check:
  // filed -> triaged: Staff only (priority must be set)
  if (currentStatus === "filed" && targetStatus === "triaged") {
    return role === "staff" || role === "admin";
  }

  // triaged -> assigned: Staff (via bid award)
  if (currentStatus === "triaged" && targetStatus === "assigned") {
    return role === "staff" || role === "admin";
  }

  // assigned -> in_progress: Assigned Contractor
  if (currentStatus === "assigned" && targetStatus === "in_progress") {
    return role === "contractor" || role === "admin";
  }

  // in_progress -> resolved: Assigned Contractor (with fix confirmation)
  if (currentStatus === "in_progress" && targetStatus === "resolved") {
    return role === "contractor" || role === "admin";
  }

  return false;
}
