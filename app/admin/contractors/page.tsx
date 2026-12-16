import React from "react";
import { getAdminContractors } from "@/actions/admin";
import { AdminContractorsClient } from "./admin-contractors-client";
import { formatAdminContractorsList } from "./format";

export const dynamic = "force-dynamic";

export default async function AdminContractorVerificationPage() {
  const res = await getAdminContractors();
  const initialContractors =
    res.ok && res.data ? formatAdminContractorsList(res.data.all || []) : [];

  return <AdminContractorsClient initialContractors={initialContractors} />;
}
