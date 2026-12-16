import React from "react";
import { getContractorBids } from "@/actions/bids";
import { ContractorBidsClient } from "./bids-client";

export const dynamic = "force-dynamic";

export default async function ContractorBidsListPage() {
  const res = await getContractorBids();
  const initialBids = res.ok && res.data ? res.data : [];

  return <ContractorBidsClient initialBids={initialBids} />;
}
