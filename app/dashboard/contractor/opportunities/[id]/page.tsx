import React from "react";
import { getGrievanceDetail } from "@/actions/grievances";
import { getContractorBids } from "@/actions/bids";
import { ContractorOpportunityDetailClient } from "./opportunity-detail-client";

export const dynamic = "force-dynamic";

export default async function ContractorOpportunityDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [detailRes, bidsRes] = await Promise.all([
    getGrievanceDetail(id),
    getContractorBids(),
  ]);

  const initialExistingBid =
    bidsRes.ok && bidsRes.data
      ? bidsRes.data.find((b: any) => b.grievance_id === id || b.grievanceId === id) || null
      : null;

  return (
    <ContractorOpportunityDetailClient
      grievanceId={id}
      initialGrievance={detailRes}
      initialExistingBid={initialExistingBid}
    />
  );
}
