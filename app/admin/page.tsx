import React from "react";
import { getAdminMetrics } from "@/actions/admin";
import { AdminOverviewClient } from "./admin-overview-client";

export const dynamic = "force-dynamic";

export default async function AdminMetricsPage() {
  const res = await getAdminMetrics();

  return <AdminOverviewClient initialMetrics={res.ok && res.data ? res.data : null} />;
}
