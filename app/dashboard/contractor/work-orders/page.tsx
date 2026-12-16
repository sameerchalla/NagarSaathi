import React from "react";
import { getContractorWorkOrders } from "@/actions/contractors";
import { ContractorWorkOrdersClient } from "./work-orders-client";

export const dynamic = "force-dynamic";

export default async function ContractorWorkOrdersPage() {
  const res = await getContractorWorkOrders();
  const initialWorkOrders = res.ok && res.data ? res.data : [];

  return <ContractorWorkOrdersClient initialWorkOrders={initialWorkOrders} />;
}
