"use client";

import React, { useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PublicShell } from "@/components/layout/public-shell";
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
import { UserRole } from "@/types/domain";
import { Building2, AlertCircle, CheckCircle2 } from "lucide-react";
import { signInWithPassword, loginAsDemoPersona } from "@/actions/auth";

const TEST_PERSONAS: Record<UserRole, { name: string; email: string }> = {
  citizen: { name: "Priya Sharma", email: "priya.sharma@example.in" },
  staff: { name: "Ramesh Iyer", email: "ramesh.iyer@example.gov.in" },
  contractor: { name: "Suresh Patel", email: "suresh.patel@example.biz" },
  admin: { name: "Meera Krishnan", email: "meera.krishnan@example.gov.in" },
};

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next");
  const registered = searchParams.get("registered") === "true";
  const emailParam = searchParams.get("email");

  const [email, setEmail] = useState(emailParam || "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const isDevOrPreview =
    process.env.NODE_ENV !== "production" &&
    process.env.NEXT_PUBLIC_ENABLE_DEMO_AUTH === "true";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      // 1. Attempt authentic Supabase Auth login
      const formData = new FormData();
      formData.set("email", email);
      formData.set("password", password);
      if (next) {
        formData.set("next", next);
      }

      const res = await signInWithPassword(formData);

      if (res.ok) {
        setIsLoading(false);
        router.push(res.data.redirectUrl);
        return;
      }

      // 2. In isolated non-production test environments, allow test persona login
      if (isDevOrPreview) {
        const matchedRole = (Object.keys(TEST_PERSONAS) as UserRole[]).find(
          (r) => TEST_PERSONAS[r].email.toLowerCase() === email.toLowerCase()
        );

        if (matchedRole) {
          const demoRes = await loginAsDemoPersona(matchedRole, next);
          if (demoRes.ok) {
            setIsLoading(false);
            router.push(demoRes.data.redirectUrl);
            return;
          }
        }
      }

      setIsLoading(false);
      setError(res.error.message || "Invalid email or password.");
    } catch (err: any) {
      setIsLoading(false);
      setError(
        err?.message || "Sign in failed. Please verify your credentials."
      );
    }
  };

  const handleSelectDemoUser = (role: UserRole) => {
    const selected = TEST_PERSONAS[role] || TEST_PERSONAS.citizen;
    setEmail(selected.email);
    setPassword("password123");
    setError(null);
  };

  const registerHref = next
    ? `/register?next=${encodeURIComponent(next)}`
    : "/register";
  const forgotPasswordHref = next
    ? `/forgot-password?next=${encodeURIComponent(next)}`
    : "/forgot-password";

  return (
    <PublicShell>
      <div className="py-12 sm:py-20 px-4 flex items-center justify-center">
        <div className="w-full max-w-md space-y-6">
          <Card className="shadow-elevation-2 border-slate-200">
            <CardHeader className="space-y-2 text-center">
              <div className="mx-auto h-12 w-12 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-primary">
                <Building2 className="h-6 w-6" />
              </div>
              <CardTitle className="text-2xl font-bold">
                Sign In to NagarSaathi
              </CardTitle>
              <CardDescription>
                Access your civic grievance redressal portal
              </CardDescription>
            </CardHeader>

            <form onSubmit={handleSubmit}>
              <CardContent className="space-y-4">
                {registered && !error && (
                  <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
                    <div>
                      <span className="font-semibold block">Registration successful!</span>
                      <span>Your account is ready. Please enter your password to sign in.</span>
                    </div>
                  </div>
                )}

                {error && (
                  <div className="p-3 rounded-md bg-rose-50 border border-destructive/20 text-xs text-destructive flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-slate-800">
                    Email Address <span className="text-destructive">*</span>
                  </label>
                  <Input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.in"
                    autoComplete="email"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-semibold text-slate-800">
                      Password <span className="text-destructive">*</span>
                    </label>
                    <Link
                      href={forgotPasswordHref}
                      className="text-xs text-primary font-semibold hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <Input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="current-password"
                  />
                </div>
              </CardContent>

              <CardFooter className="flex flex-col space-y-3">
                <Button
                  type="submit"
                  size="lg"
                  className="w-full font-bold shadow-sm"
                  isLoading={isLoading}
                >
                  Sign In
                </Button>

                <div className="text-center text-xs text-slate-600">
                  Don&apos;t have an account?{" "}
                  <Link
                    href={registerHref}
                    className="font-bold text-primary hover:underline"
                  >
                    Register as Citizen or Contractor
                  </Link>
                </div>
              </CardFooter>
            </form>
          </Card>

          {/* Quick Demo Persona Shortcuts (Non-Production Only) */}
          {isDevOrPreview && (
            <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
              <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block">
                Development Demo Personas:
              </span>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => handleSelectDemoUser("citizen")}
                  className="p-2 rounded bg-white border border-slate-200 text-left hover:border-primary transition-colors"
                >
                  <div className="font-bold text-slate-900">Priya Sharma</div>
                  <div className="text-slate-500 text-[11px]">Citizen</div>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectDemoUser("staff")}
                  className="p-2 rounded bg-white border border-slate-200 text-left hover:border-primary transition-colors"
                >
                  <div className="font-bold text-slate-900">Ramesh Iyer</div>
                  <div className="text-slate-500 text-[11px]">Municipal Staff</div>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectDemoUser("contractor")}
                  className="p-2 rounded bg-white border border-slate-200 text-left hover:border-primary transition-colors"
                >
                  <div className="font-bold text-slate-900">Suresh Patel</div>
                  <div className="text-slate-500 text-[11px]">
                    Approved Contractor
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectDemoUser("admin")}
                  className="p-2 rounded bg-white border border-slate-200 text-left hover:border-primary transition-colors"
                >
                  <div className="font-bold text-slate-900">Meera Krishnan</div>
                  <div className="text-slate-500 text-[11px]">Municipal Admin</div>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </PublicShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <PublicShell>
          <div className="py-12 sm:py-20 px-4 flex items-center justify-center">
            <div className="w-full max-w-md h-96 rounded-xl border border-slate-200 bg-white shadow-elevation-2 animate-pulse" />
          </div>
        </PublicShell>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
