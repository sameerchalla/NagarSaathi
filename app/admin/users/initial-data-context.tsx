"use client";

import React, { createContext, useContext } from "react";

export interface AdminUsersInitialData {
  users: any[];
  totalCount: number;
  error?: string;
  zones: { name: string }[];
}

export const AdminUsersInitialDataContext = createContext<AdminUsersInitialData | null>(null);

export function AdminUsersInitialDataProvider({
  value,
  children,
}: {
  value: AdminUsersInitialData;
  children: React.ReactNode;
}) {
  return (
    <AdminUsersInitialDataContext.Provider value={value}>
      {children}
    </AdminUsersInitialDataContext.Provider>
  );
}

export function useAdminUsersInitialData() {
  return useContext(AdminUsersInitialDataContext);
}
