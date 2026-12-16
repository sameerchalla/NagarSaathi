"use client";

import React, { useState } from "react";
import Link from "next/link";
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
import { ShieldCheck, CheckCircle2, Lock, Shield, AlertCircle } from "lucide-react";
import { updateProfileName as serverUpdateName } from "@/actions/auth";

export interface AdminProfileUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export function AdminProfileClient({
  initialUser,
}: {
  initialUser: AdminProfileUser | null;
}) {
  const router = useRouter();
  const [user, setUser] = useState<AdminProfileUser | null>(initialUser);
  const [name, setName] = useState(initialUser?.name || "");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setIsSaving(true);
    setError(null);
    setSaved(false);
    try {
      const res = await serverUpdateName(name.trim());
      if (res.ok) {
        setUser((prev) => (prev ? { ...prev, name: name.trim() } : prev));
        setSaved(true);
        router.refresh();
        setTimeout(() => setSaved(false), 3000);
      } else {
        setError(res.error?.message || "Failed to update administrator name.");
      }
    } catch (err: any) {
      setError(err?.message || "Failed to update administrator name.");
    } finally {
      setIsSaving(false);
    }
  };

  const activeUser = user || { id: "", name: "Administrator", email: "", role: "admin" };

  return (
    <div className="max-w-xl mx-auto space-y-6 min-w-0">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Admin Profile</h1>
        <p className="text-sm text-slate-600 mt-1">
          Municipal Platform Administrator credentials and audit logging ID.
        </p>
      </div>

      <Card className="border-slate-200 shadow-elevation-1">
        <form onSubmit={handleSave}>
          <CardHeader className="space-y-1.5 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-12 w-12 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center text-destructive font-bold text-lg shrink-0">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <CardTitle className="text-lg truncate">{activeUser.name}</CardTitle>
                <CardDescription>Municipal IT &amp; Platform Administrator</CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-6 space-y-4">
            {saved && (
              <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>Administrator name updated.</span>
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
                Administrator Full Name <span className="text-destructive">*</span>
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
                System Email Address (Read-only)
              </label>
              <Input
                type="email"
                value={activeUser.email}
                disabled
                className="bg-slate-50 text-slate-500 cursor-not-allowed"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-slate-800">
                System Role &amp; Clearance
              </label>
              <div className="p-2.5 rounded-md border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-2">
                <Shield className="h-4 w-4 text-destructive shrink-0" />
                <span>Super Administrator · Full Verification &amp; Metric Access</span>
              </div>
            </div>
          </CardContent>

          <CardFooter className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-100 p-6 bg-slate-50/50">
            <div className="flex items-start gap-2 text-xs text-slate-600">
              <Lock className="h-3.5 w-3.5 text-slate-500 shrink-0 mt-0.5" />
              <span>
                Password resets require offline administrator issuance via{" "}
                <Link href="/admin/users" className="font-semibold text-primary hover:underline">
                  Staff &amp; Access Management
                </Link>{" "}
                by a peer administrator.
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
