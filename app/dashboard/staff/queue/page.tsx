import React from "react";
import { getStaffQueue, getCategoriesAndZones } from "@/actions/grievances";
import { StaffQueueClient } from "./staff-queue-client";

export const dynamic = "force-dynamic";

export default async function StaffTriageQueuePage() {
  const [queueRes, refRes] = await Promise.all([
    getStaffQueue({ status: "pending_action" }),
    getCategoriesAndZones(),
  ]);

  return (
    <StaffQueueClient
      initialGrievances={queueRes.ok && queueRes.data ? queueRes.data : []}
      initialCategories={refRes.ok && refRes.data?.categories ? refRes.data.categories : []}
      initialZones={refRes.ok && refRes.data?.zones ? refRes.data.zones : []}
    />
  );
}
