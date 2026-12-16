import React from "react";
import { getCurrentUser } from "@/actions/auth";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const res = await getCurrentUser();
  const initialUser = res.ok ? res.data : null;

  return <AppShell initialUser={initialUser}>{children}</AppShell>;
}
