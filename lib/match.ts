import { ContractorProfile, Grievance, ContractorBid } from "@/types/domain";

export interface ContractorSuggestion {
  profile: ContractorProfile;
  activeWorkOrdersCount: number;
  hasAlreadyBid: boolean;
  matchScoreRank: number;
}

export function getContractorSuggestions(
  grievance: Grievance,
  contractors: ContractorProfile[],
  bids: ContractorBid[],
  activeGrievances: Grievance[]
): ContractorSuggestion[] {
  // 1. Candidate set: approved status, matching trade category, matching zone
  const matchingCandidates = contractors.filter((contractor) => {
    if (contractor.status !== "approved") return false;
    if (contractor.trade_category_id !== grievance.category_id) return false;
    return contractor.preferred_zones.includes(grievance.zone);
  });

  // Calculate active work orders count for each contractor
  const withMetrics = matchingCandidates.map((contractor) => {
    const activeWorkOrders = activeGrievances.filter(
      (g) =>
        g.assigned_contractor_id === contractor.id &&
        (g.status === "assigned" || g.status === "in_progress")
    ).length;

    const hasAlreadyBid = bids.some(
      (b) => b.contractor_id === contractor.id && b.grievance_id === grievance.id
    );

    return {
      profile: {
        ...contractor,
        active_work_orders_count: activeWorkOrders,
      },
      activeWorkOrdersCount: activeWorkOrders,
      hasAlreadyBid,
    };
  });

  // 2. Ranking:
  // (a) Fewest active work orders ascending
  // (b) Tiebreak by earliest approved_at ascending
  withMetrics.sort((a, b) => {
    if (a.activeWorkOrdersCount !== b.activeWorkOrdersCount) {
      return a.activeWorkOrdersCount - b.activeWorkOrdersCount;
    }
    const aDate = a.profile.approved_at ? new Date(a.profile.approved_at).getTime() : 0;
    const bDate = b.profile.approved_at ? new Date(b.profile.approved_at).getTime() : 0;
    return aDate - bDate;
  });

  // 3. Top 5 suggestions
  return withMetrics.slice(0, 5).map((item, index) => ({
    ...item,
    matchScoreRank: index + 1,
  }));
}
