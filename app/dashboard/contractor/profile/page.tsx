"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { VerificationBadge } from "@/components/grievances/bid-status-badge";
import { HardHat, CheckCircle2, AlertCircle } from "lucide-react";
import { updateProfileName as serverUpdateName } from "@/actions/auth";
import { useContractorInitialData } from "../initial-data-context";

export default function ContractorProfilePage() {
  const router = useRouter();
  const { initialUser, initialDashboardData } = useContractorInitialData();

  const [user, setUser] = useState<{ id: string; name: string; email: string; role: string } | null>(
    initialUser
  );
  const [profile, setProfile] = useState<any>(initialDashboardData?.profile || null);
  const [name, setName] = useState(initialUser?.name || "");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setUser(initialUser);
    if (initialUser?.name) {
      setName(initialUser.name);
    }
  }, [initialUser]);

  useEffect(() => {
    setProfile(initialDashboardData?.profile || null);
  }, [initialDashboardData]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setIsSaving(true);
    setError(null);
    try {
      const res = await serverUpdateName(name.trim());
      if (res.ok) {
        setUser((prev) => (prev ? { ...prev, name: name.trim() } : prev));
        setSaved(true);
        router.refresh();
        setTimeout(() => setSaved(false), 3000);
      } else {
        const msg =
          typeof res.error === "string"
            ? res.error
            : res.error?.message || "Failed to update profile name.";
        setError(msg);
      }
    } catch (err: any) {
      setError(err.message || "Failed to update profile name.");
    } finally {
      setIsSaving(false);
    }
  };

  const activeUser = user;
  const activeProfile = profile;

  return (
    <div className="max-w-xl mx-auto space-y-6 min-w-0">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Contractor Account & Credentials
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Review business registration and verified trade certifications.
        </p>
      </div>

      <Card className="border-slate-200 shadow-elevation-1">
        <form onSubmit={handleSave}>
          <CardHeader className="space-y-1.5 pb-4 border-b border-slate-100 flex flex-row items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-12 w-12 rounded-full bg-teal-50 border border-teal-200 flex items-center justify-center text-primary font-bold text-lg shrink-0">
                <HardHat className="h-6 w-6 text-primary" />
              </div>
              <div className="min-w-0">
                <CardTitle className="text-lg truncate">
                  {activeProfile?.business_name || activeUser?.name || "Contractor Profile"}
                </CardTitle>
                <CardDescription>Municipal Trade Contractor Account</CardDescription>
              </div>
            </div>
            {activeProfile && <VerificationBadge status={activeProfile.status} />}
          </CardHeader>

          <CardContent className="p-6 space-y-4">
            {saved && (
              <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>Account representative name updated.</span>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-md bg-rose-50 border border-destructive/20 text-xs text-destructive flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-slate-800">
                Representative Full Name <span className="text-destructive">*</span>
              </label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-slate-800">
                Registered Email (Read-only)
              </label>
              <Input
                type="email"
                value={activeUser?.email || ""}
                disabled
                className="bg-slate-50 text-slate-500 cursor-not-allowed"
              />
            </div>

            {activeProfile ? (
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2 flex-wrap">
                  <span className="text-slate-500">License Number:</span>
                  <span className="font-mono font-bold text-slate-900 break-all">
                    {activeProfile.license_number}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2 flex-wrap">
                  <span className="text-slate-500">Certified Trade:</span>
                  <span className="font-bold text-slate-900">
                    {activeProfile.categories?.name ||
                      activeProfile.trade_category_name ||
                      "Trade Specialization"}
                  </span>
                </div>
                <div className="space-y-1">
                  <span className="text-slate-500">Authorized Zones:</span>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {activeProfile.preferred_zones?.map((z: string) => (
                      <span
                        key={z}
                        className="px-2 py-0.5 rounded bg-white border border-slate-200 font-medium"
                      >
                        {z}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2 flex-wrap">
                  <span className="text-slate-500">License Number:</span>
                  <span className="font-mono font-bold text-slate-900">Pending Registration</span>
                </div>
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2 flex-wrap">
                  <span className="text-slate-500">Certified Trade:</span>
                  <span className="font-bold text-slate-500 italic">Pending Onboarding</span>
                </div>
                <div className="space-y-1">
                  <span className="text-slate-500">Authorized Zones:</span>
                  <p className="text-slate-400 italic pt-1">
                    Complete trade onboarding to configure service zones.
                  </p>
                </div>
              </div>
            )}
          </CardContent>

          <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-6 bg-slate-50/50">
            <Link
              href="/dashboard/contractor/onboarding"
              className="text-xs font-semibold text-primary hover:underline"
            >
              {activeProfile ? "Update Trade & Zones" : "Complete Contractor Onboarding"}
            </Link>

            <Button type="submit" size="md" isLoading={isSaving} className="font-semibold">
              Save Changes
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
