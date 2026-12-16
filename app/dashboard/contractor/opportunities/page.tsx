import React from "react";
import { getContractorOpportunities, getContractorProfile } from "@/actions/contractors";
import { getContractorBids } from "@/actions/bids";
import { ContractorOpportunitiesClient } from "./opportunities-client";

export const dynamic = "force-dynamic";

export default async function ContractorOpportunitiesPage() {
  const [profRes, oppsRes, bidsRes] = await Promise.all([
    getContractorProfile(),
    getContractorOpportunities(),
    getContractorBids(),
  ]);

  const initialProfile =
    (oppsRes.ok && oppsRes.data?.profile) ||
    (profRes.ok ? profRes.data : null);
  const initialOpportunities = oppsRes.ok && oppsRes.data ? oppsRes.data.opportunities : [];
  const initialBids = bidsRes.ok && bidsRes.data ? bidsRes.data : [];

  return (
    <ContractorOpportunitiesClient
      initialProfile={initialProfile}
      initialOpportunities={initialOpportunities}
      initialBids={initialBids}
    />
  );
}
