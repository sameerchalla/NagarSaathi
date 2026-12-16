import React from "react";
import { getCurrentUser } from "@/actions/auth";
import { getStaffDashboardData, getCategoriesAndZones } from "@/actions/grievances";
import { StaffOverviewClient } from "./staff-overview-client";

export const dynamic = "force-dynamic";

export default async function StaffOverviewPage() {
  const [userRes, dashRes, refRes] = await Promise.all([
    getCurrentUser(),
    getStaffDashboardData(),
    getCategoriesAndZones(),
  ]);

  return (
    <StaffOverviewClient
      initialUser={userRes.ok && userRes.data ? userRes.data : null}
      initialData={dashRes.ok && dashRes.data ? dashRes.data : null}
      initialCategories={refRes.ok && refRes.data?.categories ? refRes.data.categories : []}
    />
  );
}
