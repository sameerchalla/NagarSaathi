import React from "react";
import { getCurrentUser, getOwnStaffJurisdictions } from "@/actions/auth";
import { StaffProfileClient } from "./staff-profile-client";

export const dynamic = "force-dynamic";

export default async function StaffProfilePage() {
  const [userRes, zonesRes] = await Promise.all([
    getCurrentUser(),
    getOwnStaffJurisdictions(),
  ]);

  return (
    <StaffProfileClient
      initialUser={userRes.ok && userRes.data ? userRes.data : null}
      initialZones={zonesRes.ok && Array.isArray(zonesRes.data) ? zonesRes.data : []}
    />
  );
}
