import React from "react";
import { getCitizenGrievances, getCategoriesAndZones } from "@/actions/grievances";
import { CitizenGrievancesClient } from "./grievances-client";

export const dynamic = "force-dynamic";

export default async function CitizenGrievancesListPage() {
  const [listRes, refRes] = await Promise.all([
    getCitizenGrievances("all"),
    getCategoriesAndZones(),
  ]);

  const initialGrievances = listRes.ok ? listRes.data : [];
  const initialCategories = refRes.ok ? refRes.data.categories : [];

  return (
    <CitizenGrievancesClient
      initialGrievances={initialGrievances}
      initialCategories={initialCategories}
    />
  );
}
