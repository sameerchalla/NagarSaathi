"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { PublicShell } from "@/components/layout/public-shell";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { getCurrentUser } from "@/actions/auth";
import { CheckCircle2, ArrowRight, Loader2 } from "lucide-react";

export default function VerifyPage() {
  const router = useRouter();
  const [user, setUser] = useState<{ id: string; name: string; email: string; role: string } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await getCurrentUser();
        if (active && res.ok && res.data) {
          setUser(res.data);
        }
      } catch {
        // Unauthenticated
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const handleContinue = async () => {
    if (!user) {
      router.push("/login");
      return;
    }
    if (user.role === "contractor") {
      router.push("/dashboard/contractor/onboarding");
    } else if (user.role === "staff") {
      router.push("/dashboard/staff");
    } else if (user.role === "admin") {
      router.push("/admin");
    } else {
      router.push("/dashboard/citizen");
    }
  };

  const activeUser = user || { name: "Municipal User", email: "", role: "citizen" };

  return (
    <PublicShell>
      <div className="py-16 sm:py-24 px-4 flex items-center justify-center">
        <Card className="w-full max-w-md text-center shadow-elevation-2 border-slate-200">
          <CardHeader className="space-y-3">
            <div className="mx-auto h-16 w-16 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
              <CheckCircle2 className="h-9 w-9" />
            </div>
            <CardTitle as="h1" className="text-2xl font-bold text-slate-900">
              Email Verified Successfully!
            </CardTitle>
            <CardDescription className="text-sm text-slate-600">
              Your municipal credentials have been authenticated. You can now access your dashboard.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3">
            {loading ? (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-600 flex items-center justify-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                <span>Verifying session credentials...</span>
              </div>
            ) : (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700">
                Signed in as: <strong className="text-slate-900">{activeUser.name}</strong>
                {activeUser.email ? ` (${activeUser.email})` : ""}
              </div>
            )}
          </CardContent>

          <CardFooter className="flex flex-col gap-3">
            <Button size="lg" className="w-full gap-2 font-bold" onClick={handleContinue}>
              <span>
                Proceed to{" "}
                {activeUser.role === "contractor"
                  ? "Contractor Onboarding"
                  : activeUser.role === "staff"
                  ? "Staff Operations Hub"
                  : activeUser.role === "admin"
                  ? "Admin Observability"
                  : "Citizen Dashboard"}
              </span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </CardFooter>
        </Card>
      </div>
    </PublicShell>
  );
}
