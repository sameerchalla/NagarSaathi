import React from "react";
import { getCategoriesAndZones } from "@/actions/grievances";
import { NewGrievanceClient } from "./new-grievance-client";

export const dynamic = "force-dynamic";

export default async function NewGrievancePage() {
  const refRes = await getCategoriesAndZones();
  const initialCategories = refRes.ok ? refRes.data.categories : [];
  const initialZones = refRes.ok ? refRes.data.zones : [];

  return (
    <NewGrievanceClient
      initialCategories={initialCategories}
      initialZones={initialZones}
    />
  );
}
