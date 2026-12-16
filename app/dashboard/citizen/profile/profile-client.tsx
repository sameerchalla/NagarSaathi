"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { updateOwnName as serverUpdateName } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { CheckCircle2, Lock, Shield, AlertCircle } from "lucide-react";

interface CitizenProfileUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export function CitizenProfileClient({
  initialUser,
}: {
  initialUser: CitizenProfileUser | null;
}) {
  const router = useRouter();
  const [liveUser, setLiveUser] = useState<CitizenProfileUser | null>(initialUser);
  const [name, setName] = useState(initialUser?.name || "");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setLiveUser(initialUser);
    if (initialUser?.name) {
      setName(initialUser.name);
    }
  }, [initialUser]);

  const activeUser = liveUser || {
    id: "",
    name: "",
    email: "",
    role: "citizen",
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setIsSaving(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.set("name", name.trim());
      const res = await serverUpdateName(formData);

      if (res.ok) {
        setLiveUser((prev) => (prev ? { ...prev, name: name.trim() } : prev));
        setSaved(true);
        router.refresh();
        setTimeout(() => setSaved(false), 3000);
      } else {
        setError(res.error.message || "Failed to update profile name.");
      }
    } catch (err: any) {
      setError(err?.message || "Failed to update profile name.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto space-y-6 min-w-0">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Citizen Profile</h1>
        <p className="text-sm text-slate-600 mt-1">
          Manage your verified citizen account details and preferences.
        </p>
      </div>

      <Card className="border-slate-200 shadow-elevation-1">
        <form onSubmit={handleSave}>
          <CardHeader className="space-y-1.5 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-12 w-12 rounded-full bg-teal-50 border border-teal-200 flex items-center justify-center text-primary font-bold text-lg shrink-0">
                {activeUser.name ? activeUser.name.charAt(0) : "C"}
              </div>
              <div className="min-w-0">
                <CardTitle className="text-lg truncate">{activeUser.name || "Citizen"}</CardTitle>
                <CardDescription className="capitalize">
                  Verified {activeUser.role} Account
                </CardDescription>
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
                Full Name <span className="text-destructive">*</span>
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
                Email Address (Read-only)
              </label>
              <Input
                type="email"
                value={activeUser.email}
                disabled
                className="bg-slate-50 text-slate-500 cursor-not-allowed"
              />
              <p className="text-[11px] text-slate-500">
                Email address is linked to municipal verification and cannot be changed directly.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-slate-800">Account Role</label>
              <div className="p-2.5 rounded-md border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-2">
                <Shield className="h-4 w-4 text-primary shrink-0" />
                <span className="capitalize">{activeUser.role}</span>
              </div>
            </div>
          </CardContent>

          <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-6 bg-slate-50/50">
            <Link
              href="/forgot-password"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Change Password</span>
            </Link>

            <Button type="submit" size="sm" disabled={isSaving} className="font-bold">
              {isSaving ? "Saving..." : "Save Changes"}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
