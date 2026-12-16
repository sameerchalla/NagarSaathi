import React from "react";
import { getGrievanceDetail } from "@/actions/grievances";
import { getGrievanceBids } from "@/actions/bids";
import { getStaffContractors } from "@/actions/contractors";
import { StaffWorkbenchClient } from "./staff-workbench-client";

export const dynamic = "force-dynamic";

export default async function StaffWorkbenchPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [detailRes, bidsRes, contractorsRes] = await Promise.all([
    getGrievanceDetail(id),
    getGrievanceBids(id),
    getStaffContractors(),
  ]);

  return (
    <StaffWorkbenchClient
      grievanceId={id}
      initialGrievance={detailRes}
      initialBids={bidsRes.ok && bidsRes.data ? bidsRes.data : []}
      initialContractors={contractorsRes.ok && contractorsRes.data ? contractorsRes.data : []}
    />
  );
}
