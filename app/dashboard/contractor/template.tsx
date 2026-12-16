import React from "react";
import { getContractorDashboardData } from "@/actions/contractors";
import { getCurrentUser } from "@/actions/auth";
import { ContractorInitialDataProvider } from "./initial-data-context";

export default async function ContractorTemplate({
  children,
}: {
  children: React.ReactNode;
}) {
  const [dashRes, userRes] = await Promise.all([
    getContractorDashboardData(),
    getCurrentUser(),
  ]);

  const initialDashboardData = dashRes.ok ? dashRes.data : null;
  const initialUser = userRes.ok && userRes.data ? userRes.data : null;

  return (
    <ContractorInitialDataProvider
      value={{
        initialDashboardData,
        initialUser,
      }}
    >
      {children}
    </ContractorInitialDataProvider>
  );
}
