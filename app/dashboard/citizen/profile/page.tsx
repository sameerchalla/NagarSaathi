import React from "react";
import { getCurrentUser } from "@/actions/auth";
import { CitizenProfileClient } from "./profile-client";

export const dynamic = "force-dynamic";

export default async function CitizenProfilePage() {
  const userRes = await getCurrentUser();
  const initialUser = userRes.ok && userRes.data ? userRes.data : null;

  return <CitizenProfileClient initialUser={initialUser} />;
}
