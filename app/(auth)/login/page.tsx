import React from "react";
import { isDemoAuthAllowed } from "@/lib/demo-session";
import { LoginClient } from "./login-client";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    next?: string;
    registered?: string;
    email?: string;
    error?: string;
  }>;
}) {
  const resolvedParams = await searchParams;
  const isDemoEnabled = isDemoAuthAllowed();

  return (
    <LoginClient
      isDemoEnabled={isDemoEnabled}
      initialSearchParams={resolvedParams}
    />
  );
}
