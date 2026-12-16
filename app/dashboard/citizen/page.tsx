import React from "react";
import { getCitizenDashboardData, getCategoriesAndZones } from "@/actions/grievances";
import { getCurrentUser } from "@/actions/auth";
import { CitizenOverviewClient } from "./citizen-overview-client";

export const dynamic = "force-dynamic";

export default async function CitizenOverviewPage() {
  const [dashRes, refRes, userRes] = await Promise.all([
    getCitizenDashboardData(),
    getCategoriesAndZones(),
    getCurrentUser(),
  ]);

  const initialData = dashRes.ok ? dashRes.data : null;
  const initialCategories = refRes.ok ? refRes.data.categories : [];
  const initialUserName = userRes.ok && userRes.data?.name ? userRes.data.name : "";

  return (
    <CitizenOverviewClient
      initialData={initialData}
      initialCategories={initialCategories}
      initialUserName={initialUserName}
    />
  );
}
