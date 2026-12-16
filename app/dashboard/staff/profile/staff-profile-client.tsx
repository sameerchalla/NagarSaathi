"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Building2, CheckCircle2, Lock, Shield, AlertCircle, MapPin } from "lucide-react";
import { updateProfileName as serverUpdateName } from "@/actions/auth";

export interface StaffProfileUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export function StaffProfileClient({
  initialUser,
  initialZones,
}: {
  initialUser: StaffProfileUser | null;
  initialZones: string[];
}) {
  const router = useRouter();
  const [user, setUser] = useState<StaffProfileUser | null>(initialUser);
  const [assignedZones] = useState<string[]>(initialZones);
  const [name, setName] = useState(initialUser?.name || "");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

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

  return (
    <div className="max-w-xl mx-auto space-y-6 min-w-0">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Staff Officer Profile</h1>
        <p className="text-sm text-slate-600 mt-1">
          Municipal Operations credentials and system access permissions.
        </p>
      </div>

      <Card className="border-slate-200 shadow-elevation-1">
        <form onSubmit={handleSave}>
          <CardHeader className="space-y-1.5 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-12 w-12 rounded-full bg-teal-50 border border-teal-200 flex items-center justify-center text-primary font-bold text-lg shrink-0">
                <Building2 className="h-6 w-6 text-primary" />
              </div>
              <div className="min-w-0">
                <CardTitle className="text-lg truncate">
                  {activeUser?.name || "Staff Officer"}
                </CardTitle>
                <CardDescription>Municipal Operations &amp; Dispatch Officer</CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-6 space-y-4">
            {saved && (
              <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>Profile name updated successfully.</span>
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
                Staff Name <span className="text-destructive">*</span>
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
                Government Email Address (Read-only)
              </label>
              <Input
                type="email"
                value={activeUser?.email || ""}
                disabled
                className="bg-slate-50 text-slate-500 cursor-not-allowed"
              />
              <p className="text-[11px] text-slate-500">
                Municipal staff accounts are provisioned and audited by municipal IT administration.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-slate-800">
                Assigned Municipal Jurisdictions
              </label>
              <div className="p-3 rounded-md border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 space-y-2">
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-primary shrink-0" />
                  <span>
                    {assignedZones.length > 0
                      ? `Scoped to ${assignedZones.length} municipal zone${
                          assignedZones.length === 1 ? "" : "s"
                        }`
                      : "Unassigned (No municipal zones assigned)"}
                  </span>
                </div>
                {assignedZones.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {assignedZones.map((zone) => (
                      <span
                        key={zone}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-teal-50 text-teal-800 border border-teal-200 font-medium"
                      >
                        <MapPin className="h-3 w-3 text-teal-700 shrink-0" />
                        <span>{zone}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </CardContent>

          <CardFooter className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-100 p-6 bg-slate-50/50">
            <div className="flex items-start gap-2 text-xs text-slate-600">
              <Lock className="h-3.5 w-3.5 text-slate-500 shrink-0 mt-0.5" />
              <span>
                For password resets, contact a municipal system administrator for an offline
                temporary password reset.
              </span>
            </div>

            <Button type="submit" size="md" isLoading={isSaving} className="font-semibold shrink-0">
              Save Changes
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
