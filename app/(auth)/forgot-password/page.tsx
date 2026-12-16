"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { PublicShell } from "@/components/layout/public-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { KeyRound, CheckCircle2, ArrowLeft, Info } from "lucide-react";
import { requestPasswordReset } from "@/actions/auth";

export default function ForgotPasswordPage() {
  const emailRef = useRef<HTMLInputElement>(null);
  const [next, setNext] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    setIsHydrated(true);
    const param = new URLSearchParams(window.location.search).get("next");
    if (param) setNext(param);
    if (emailRef.current?.value) {
      setEmail(emailRef.current.value);
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const currentEmail = (emailRef.current?.value ?? email).trim();
    setEmail(currentEmail);
    setIsLoading(true);

    try {
      const formData = new FormData();
      formData.set("email", currentEmail);
      await requestPasswordReset(formData);
    } catch {
      // Neutral response to mitigate account enumeration
    } finally {
      setIsLoading(false);
      setSubmitted(true);
    }
  };

  const loginHref = next ? `/login?next=${encodeURIComponent(next)}` : "/login";

  return (
    <PublicShell>
      <div className="py-16 sm:py-24 px-4 flex items-center justify-center">
        <Card className="w-full max-w-md shadow-elevation-2 border-slate-200">
          <CardHeader className="space-y-2 text-center">
            <div className="mx-auto h-12 w-12 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-primary">
              <KeyRound className="h-6 w-6" />
            </div>
            <CardTitle as="h1" className="text-2xl font-bold">
              Reset Password
            </CardTitle>
            <CardDescription>
              Self-service recovery for Citizen &amp; Contractor accounts
            </CardDescription>
          </CardHeader>

          {submitted ? (
            <CardContent className="space-y-4 text-center">
              <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm leading-relaxed">
                <CheckCircle2 className="h-6 w-6 text-emerald-600 mx-auto mb-2" />
                <p className="font-semibold">Recovery instructions processed</p>
                <p className="text-xs text-emerald-800 mt-1">
                  If an eligible Citizen or Contractor account matches <strong>{email}</strong>, we have dispatched instructions to reset your password.
                </p>
              </div>
              <div className="pt-2">
                <Link href={loginHref}>
                  <Button variant="outline" size="sm" className="w-full">
                    Return to Sign In
                  </Button>
                </Link>
              </div>
            </CardContent>
          ) : (
            <form onSubmit={handleSubmit}>
              <CardContent className="space-y-4">
                <div className="p-3 rounded-md bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-start gap-2">
                  <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    Self-service email password reset is available exclusively for{" "}
                    <strong>Citizen</strong> and <strong>Contractor</strong> accounts. Municipal
                    staff officers and administrators must contact a system administrator for an
                    offline temporary password reset.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-slate-800">
                    Registered Email Address <span className="text-destructive">*</span>
                  </label>
                  <Input
                    ref={emailRef}
                    type="email"
                    required
                    defaultValue=""
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.in"
                    autoComplete="email"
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
                  Send Recovery Link
                </Button>
                <Link
                  href={loginHref}
                  className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 pt-2"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to Sign In</span>
                </Link>
              </CardFooter>
            </form>
          )}
        </Card>
      </div>
    </PublicShell>
  );
}
