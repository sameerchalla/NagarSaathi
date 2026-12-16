"use client";

import React, { createContext, useContext } from "react";

export interface ContractorDashboardInitialData {
  profile: any | null;
  activeWorkOrdersCount: number;
  openBidsCount: number;
  awardedBidsCount: number;
  matchingOpportunitiesCount: number;
  recentWorkOrders: any[];
}

export interface ContractorInitialUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface ContractorInitialDataContextValue {
  initialDashboardData: ContractorDashboardInitialData | null;
  initialUser: ContractorInitialUser | null;
}

const ContractorInitialDataContext = createContext<ContractorInitialDataContextValue>({
  initialDashboardData: null,
  initialUser: null,
});

export function ContractorInitialDataProvider({
  value,
  children,
}: {
  value: ContractorInitialDataContextValue;
  children: React.ReactNode;
}) {
  return (
    <ContractorInitialDataContext.Provider value={value}>
      {children}
    </ContractorInitialDataContext.Provider>
  );
}

export function useContractorInitialData() {
  return useContext(ContractorInitialDataContext);
}
