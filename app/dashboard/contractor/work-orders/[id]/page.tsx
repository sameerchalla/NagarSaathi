import React from "react";
import { getGrievanceDetail } from "@/actions/grievances";
import { ContractorWorkOrderDetailClient } from "./work-order-detail-client";

export const dynamic = "force-dynamic";

export default async function ContractorWorkOrderExecutionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const initialGrievance = await getGrievanceDetail(id);

  return (
    <ContractorWorkOrderDetailClient
      grievanceId={id}
      initialGrievance={initialGrievance}
    />
  );
}
