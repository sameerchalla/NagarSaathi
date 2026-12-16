import React from "react";
import { getCurrentUser } from "@/actions/auth";
import { AdminProfileClient } from "./admin-profile-client";

export const dynamic = "force-dynamic";

export default async function AdminProfilePage() {
  const res = await getCurrentUser();

  return <AdminProfileClient initialUser={res.ok && res.data ? res.data : null} />;
}
