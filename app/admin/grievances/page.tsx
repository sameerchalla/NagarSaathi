import React from "react";
import { getAdminGrievances } from "@/actions/admin";
import { getCategoriesAndZones } from "@/actions/grievances";
import { AdminGrievancesClient } from "./admin-grievances-client";

export const dynamic = "force-dynamic";

export default async function AdminGrievanceOversightPage() {
  const [grievanceRes, metaRes] = await Promise.all([
    getAdminGrievances(),
    getCategoriesAndZones(),
  ]);

  return (
    <AdminGrievancesClient
      initialGrievances={grievanceRes.ok && grievanceRes.data ? grievanceRes.data : []}
      initialCategories={metaRes.ok && metaRes.data?.categories ? metaRes.data.categories : []}
      initialZones={metaRes.ok && metaRes.data?.zones ? metaRes.data.zones : []}
    />
  );
}
