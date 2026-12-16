import React from "react";
import { getStaffContractors } from "@/actions/contractors";
import { StaffContractorsClient, type StaffContractorItem } from "./staff-contractors-client";

export const dynamic = "force-dynamic";

export default async function StaffContractorDirectoryPage() {
  const res = await getStaffContractors();

  const initialContractors: StaffContractorItem[] =
    res.ok && Array.isArray(res.data)
      ? res.data.map((c: any) => ({
          id: c.id,
          business_name: c.business_name,
          license_number: c.license_number,
          status: c.status,
          trade_category_name: c.categories?.name || c.trade_category_name || "General Works",
          preferred_zones: c.preferred_zones || [],
          active_work_orders_count: c.active_work_orders_count ?? 0,
        }))
      : [];

  return <StaffContractorsClient initialContractors={initialContractors} />;
}
