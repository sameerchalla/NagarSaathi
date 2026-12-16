"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PublicShell } from "@/components/layout/public-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { User, HardHat, Building2, AlertCircle } from "lucide-react";
import { signUpCitizen } from "@/actions/auth";

export default function RegisterPage() {
  const router = useRouter();
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmPasswordRef = useRef<HTMLInputElement>(null);
  const [next, setNext] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [role, setRole] = useState<"citizen" | "contractor">("citizen");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    setIsHydrated(true);
    const param = new URLSearchParams(window.location.search).get("next");
    if (param) setNext(param);
    if (nameRef.current?.value) setName(nameRef.current.value);
    if (emailRef.current?.value) setEmail(emailRef.current.value);
    if (passwordRef.current?.value) setPassword(passwordRef.current.value);
    if (confirmPasswordRef.current?.value) setConfirmPassword(confirmPasswordRef.current.value);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const currentName = nameRef.current?.value ?? name;
    const currentEmail = emailRef.current?.value ?? email;
    const currentPassword = passwordRef.current?.value ?? password;
    const currentConfirmPassword = confirmPasswordRef.current?.value ?? confirmPassword;

    if (currentName.trim().length < 2) {
      setError("Please enter your full legal name (at least 2 characters).");
      return;
    }
    if (!currentEmail.includes("@") || !currentEmail.includes(".")) {
      setError("Please enter a valid municipal email address.");
      return;
    }
    if (currentPassword.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }
    if (currentConfirmPassword && currentPassword !== currentConfirmPassword) {
      setError("Passwords do not match. Please verify.");
      return;
    }

    setIsLoading(true);

    try {
      const formData = new FormData();
      formData.set("name", currentName);
      formData.set("email", currentEmail);
      formData.set("password", currentPassword);
      formData.set("role", role);

      const res = await signUpCitizen(formData);

      setIsLoading(false);
      if (res.ok) {
        if (res.data.hasSession && res.data.redirectUrl) {
          router.push(res.data.redirectUrl);
          return;
        }

        const loginTarget = next
          ? `/login?registered=true&email=${encodeURIComponent(currentEmail)}&next=${encodeURIComponent(next)}`
          : `/login?registered=true&email=${encodeURIComponent(currentEmail)}`;

        router.push(loginTarget);
        return;
      }

      setError(res.error.message || "Registration failed. Please try again.");
    } catch (err: any) {
      setIsLoading(false);
      setError(err?.message || "Registration failed. Please try again.");
    }
  };

  return (
    <PublicShell>
      <div className="py-12 sm:py-20 px-4 flex items-center justify-center">
        <div className="w-full max-w-md space-y-6">
          <Card className="shadow-elevation-2 border-slate-200">
            <CardHeader className="space-y-2 text-center">
              <div className="mx-auto h-12 w-12 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-primary">
                <Building2 className="h-6 w-6" />
              </div>
              <CardTitle as="h1" className="text-2xl font-bold">
                Create an Account
              </CardTitle>
              <CardDescription>
                Register to file civic complaints or bid on municipal contracts
              </CardDescription>
            </CardHeader>

            <form onSubmit={handleSubmit}>
              <CardContent className="space-y-4">
                {error && (
                  <div className="p-3 rounded-md bg-rose-50 border border-destructive/20 text-xs text-destructive flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                {/* Role Selector (Citizen vs Contractor only) */}
                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-slate-800">
                    Register As <span className="text-destructive">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setRole("citizen")}
                      className={`p-3 rounded-lg border text-left flex items-start gap-2.5 transition-all ${
                        role === "citizen"
                          ? "border-primary bg-primary/5 text-primary ring-2 ring-primary/20"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <User className="h-5 w-5 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold text-sm">Citizen</div>
                        <div className="text-[11px] text-slate-500">File complaints & track fixes</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRole("contractor")}
                      className={`p-3 rounded-lg border text-left flex items-start gap-2.5 transition-all ${
                        role === "contractor"
                          ? "border-primary bg-primary/5 text-primary ring-2 ring-primary/20"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <HardHat className="h-5 w-5 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold text-sm">Contractor</div>
                        <div className="text-[11px] text-slate-500">Bid on municipal works</div>
                      </div>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 italic mt-1">
                    * Municipal Staff and Admin accounts are securely provisioned by municipal IT.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-slate-800">
                    Full Name <span className="text-destructive">*</span>
                  </label>
                  <Input
                    ref={nameRef}
                    required
                    defaultValue=""
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Ramesh Chandra"
                    autoComplete="name"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-slate-800">
                    Email Address <span className="text-destructive">*</span>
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

                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-slate-800">
                    Password (min. 8 characters) <span className="text-destructive">*</span>
                  </label>
                  <Input
                    ref={passwordRef}
                    type="password"
                    required
                    defaultValue=""
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="new-password"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-slate-800">
                    Confirm Password
                  </label>
                  <Input
                    ref={confirmPasswordRef}
                    type="password"
                    defaultValue=""
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    autoComplete="new-password"
                  />
                </div>
              </CardContent>

              <CardFooter className="flex flex-col space-y-3">
                <Button
                  type="submit"
                  size="lg"
                  className="w-full font-bold shadow-sm"
                  disabled={isLoading || !isHydrated}
                  isLoading={isLoading}
                >
                  Complete Registration
                </Button>

                <div className="text-center text-xs text-slate-600">
                  Already registered?{" "}
                  <Link
                    href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"}
                    className="font-bold text-primary hover:underline"
                  >
                    Sign in to your account
                  </Link>
                </div>
              </CardFooter>
            </form>
          </Card>
        </div>
      </div>
    </PublicShell>
  );
}
