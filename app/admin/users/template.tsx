import React from "react";
import { getManagedUsers } from "@/actions/admin-provisioning";
import { getCategoriesAndZones } from "@/actions/grievances";
import { AdminUsersInitialDataProvider } from "./initial-data-context";

export const dynamic = "force-dynamic";

export default async function AdminUsersTemplate({
  children,
}: {
  children: React.ReactNode;
}) {
  const [usersRes, metaRes] = await Promise.all([
    getManagedUsers({ tab: "all", page: 1, pageSize: 25 }),
    getCategoriesAndZones(),
  ]);

  return (
    <AdminUsersInitialDataProvider
      value={{
        users: usersRes.users || [],
        totalCount: usersRes.totalCount || 0,
        error: usersRes.error,
        zones: metaRes.ok && metaRes.data?.zones ? metaRes.data.zones : [],
      }}
    >
      {children}
    </AdminUsersInitialDataProvider>
  );
}
