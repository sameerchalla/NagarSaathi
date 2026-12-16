"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PublicShell } from "@/components/layout/public-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Lock, CheckCircle2, AlertCircle } from "lucide-react";
import { updatePassword } from "@/actions/auth";

export default function ResetPasswordPage() {
  const router = useRouter();
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmPasswordRef = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    setIsHydrated(true);
    if (passwordRef.current?.value) setPassword(passwordRef.current.value);
    if (confirmPasswordRef.current?.value) setConfirmPassword(confirmPasswordRef.current.value);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const currentPassword = passwordRef.current?.value ?? password;
    const currentConfirmPassword = confirmPasswordRef.current?.value ?? confirmPassword;

    if (currentPassword.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (currentPassword !== currentConfirmPassword) {
      setError("Passwords do not match. Please verify.");
      return;
    }

    setIsLoading(true);

    try {
      const formData = new FormData();
      formData.set("password", currentPassword);
      const res = await updatePassword(formData);

      setIsLoading(false);
      if (res.ok) {
        setSuccess(true);
      } else {
        setError(res.error.message || "Failed to update password. Please request a new recovery link.");
      }
    } catch (err: any) {
      setIsLoading(false);
      setError(err?.message || "Failed to update password.");
    }
  };

  return (
    <PublicShell>
      <div className="py-16 sm:py-24 px-4 flex items-center justify-center">
        <Card className="w-full max-w-md shadow-elevation-2 border-slate-200">
          <CardHeader className="space-y-2 text-center">
            <div className="mx-auto h-12 w-12 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-primary">
              <Lock className="h-6 w-6" />
            </div>
            <CardTitle as="h1" className="text-2xl font-bold">Set New Password</CardTitle>
            <CardDescription>
              Create a secure replacement password for your account
            </CardDescription>
          </CardHeader>

          {success ? (
            <CardContent className="space-y-4 text-center">
              <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm leading-relaxed">
                <CheckCircle2 className="h-6 w-6 text-emerald-600 mx-auto mb-2" />
                <p className="font-semibold">Password updated successfully</p>
                <p className="text-xs text-emerald-800 mt-1">
                  You can now sign in with your updated credentials.
                </p>
              </div>
              <Button
                size="lg"
                className="w-full font-bold"
                onClick={() => router.push("/login")}
              >
                Sign In Now
              </Button>
            </CardContent>
          ) : (
            <form onSubmit={handleSubmit}>
              <CardContent className="space-y-4">
                {error && (
                  <div className="p-3 rounded-md bg-rose-50 border border-destructive/20 text-xs text-destructive flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-slate-800">
                    New Password <span className="text-destructive">*</span>
                  </label>
                  <Input
                    ref={passwordRef}
                    type="password"
                    required
                    defaultValue=""
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min. 8 characters"
                    autoComplete="new-password"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-slate-800">
                    Confirm Password <span className="text-destructive">*</span>
                  </label>
                  <Input
                    ref={confirmPasswordRef}
                    type="password"
                    required
                    defaultValue=""
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    autoComplete="new-password"
                  />
                </div>
              </CardContent>

              <CardFooter className="flex flex-col gap-3">
                <Button
                  type="submit"
                  size="lg"
                  className="w-full font-bold shadow-sm"
                  disabled={isLoading || !isHydrated}
                  isLoading={isLoading}
                >
                  Save New Password
                </Button>
                <Link
                  href="/login"
                  className="text-xs text-slate-600 hover:text-slate-900 font-semibold pt-1"
                >
                  Cancel and return to Sign In
                </Link>
              </CardFooter>
            </form>
          )}
        </Card>
      </div>
    </PublicShell>
  );
}
