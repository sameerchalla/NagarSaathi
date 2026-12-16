import React from "react";
import { getGrievanceDetail } from "@/actions/grievances";
import { CitizenGrievanceDetailClient } from "./grievance-detail-client";

export const dynamic = "force-dynamic";

export default async function CitizenGrievanceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const initialGrievance = await getGrievanceDetail(id);

  return (
    <CitizenGrievanceDetailClient
      grievanceId={id}
      initialGrievance={initialGrievance}
    />
  );
}
