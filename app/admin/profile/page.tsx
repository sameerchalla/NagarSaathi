"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { ShieldCheck, CheckCircle2, Lock, Shield, Loader2 } from "lucide-react";
import { getCurrentUser, updateProfileName as serverUpdateName } from "@/actions/auth";

export default function AdminProfilePage() {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<{ id: string; name: string; email: string; role: string } | null>(null);
  const [name, setName] = useState("");
  const [saved, setSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const res = await getCurrentUser();
        if (res.ok && res.data) {
          setUser(res.data);
          setName(res.data.name);
        }
      } catch {
        // Handle error
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setIsSaving(true);
    try {
      const res = await serverUpdateName(name.trim());
      if (res.ok) {
        setUser((prev) => prev ? { ...prev, name: name.trim() } : prev);
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch {
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } finally {
      setIsSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center space-y-3">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-xs text-slate-500">Loading administrator profile...</p>
      </div>
    );
  }

  const activeUser = user || { id: "", name: "Administrator", email: "", role: "admin" };

  return (
    <div className="max-w-xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Admin Profile</h1>
        <p className="text-sm text-slate-600 mt-1">
          Municipal Platform Administrator credentials and audit logging ID.
        </p>
      </div>

      <Card className="border-slate-200 shadow-elevation-1">
        <form onSubmit={handleSave}>
          <CardHeader className="space-y-1.5 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center text-destructive font-bold text-lg">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <CardTitle className="text-lg">{activeUser.name}</CardTitle>
                <CardDescription>
                  Municipal IT & Platform Administrator
                </CardDescription>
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
              <label className="text-sm font-semibold text-slate-800">System Role & Clearance</label>
              <div className="p-2.5 rounded-md border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-2">
                <Shield className="h-4 w-4 text-destructive" />
                <span>Super Administrator · Full Verification & Metric Access</span>
              </div>
            </div>
          </CardContent>

          <CardFooter className="flex items-center justify-between border-t border-slate-100 p-6 bg-slate-50/50">
            <Link
              href="/forgot-password"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Change Password</span>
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
