import React from "react";
import { getContractorProfile } from "@/actions/contractors";
import { getCategoriesAndZones } from "@/actions/grievances";
import { ContractorOnboardingClient } from "./onboarding-client";

export const dynamic = "force-dynamic";

export default async function ContractorOnboardingPage() {
  const [profileRes, metaRes] = await Promise.all([
    getContractorProfile(),
    getCategoriesAndZones(),
  ]);

  const initialProfile = profileRes.ok ? profileRes.data : null;
  const initialCategories = metaRes.ok && metaRes.data?.categories ? metaRes.data.categories : [];
  const initialZones = metaRes.ok && metaRes.data?.zones ? metaRes.data.zones : [];

  return (
    <ContractorOnboardingClient
      initialProfile={initialProfile}
      initialCategories={initialCategories}
      initialZones={initialZones}
    />
  );
}
