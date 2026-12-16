"use client";

import React, { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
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
import {
  KeyRound,
  ShieldCheck,
  Check,
  X,
  Eye,
  EyeOff,
  AlertCircle,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { completeFirstLoginPasswordChange } from "@/actions/auth";

export default function FirstLoginPage() {
  const router = useRouter();

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Policy Checks
  const checks = useMemo(() => {
    return {
      minLength: newPassword.length >= 8 && newPassword.length <= 128,
      hasUpper: /[A-Z]/.test(newPassword),
      hasLower: /[a-z]/.test(newPassword),
      hasDigit: /[0-9]/.test(newPassword),
      hasSymbol: /[!@#$%^&*()_+\-=[\]{}|;:,.<>?]/.test(newPassword),
      matches:
        confirmPassword.length > 0 && newPassword === confirmPassword,
    };
  }, [newPassword, confirmPassword]);

  const allPassed =
    checks.minLength &&
    checks.hasUpper &&
    checks.hasLower &&
    checks.hasDigit &&
    checks.hasSymbol &&
    checks.matches;

  // Strength score (0-4)
  const strengthScore = useMemo(() => {
    let score = 0;
    if (newPassword.length >= 8) score++;
    if (checks.hasUpper && checks.hasLower) score++;
    if (checks.hasDigit) score++;
    if (checks.hasSymbol) score++;
    return score;
  }, [newPassword, checks]);

  const strengthLabel = useMemo(() => {
    if (!newPassword) return "";
    if (strengthScore <= 1) return "Weak";
    if (strengthScore === 2) return "Fair";
    if (strengthScore === 3) return "Good";
    return "Strong";
  }, [newPassword, strengthScore]);

  const strengthColor = useMemo(() => {
    if (strengthScore <= 1) return "bg-rose-500";
    if (strengthScore === 2) return "bg-amber-500";
    if (strengthScore === 3) return "bg-blue-500";
    return "bg-emerald-500";
  }, [strengthScore]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!allPassed) {
      setErrorMessage("Please ensure all password policy requirements are met before proceeding.");
      return;
    }

    setIsLoading(true);

    try {
      const res = await completeFirstLoginPasswordChange({
        newPassword,
        confirmPassword,
      });

      if (res.success) {
        toast.success("Password updated successfully. Welcome to NagarSaathi!");
        const targetUrl = res.redirectUrl || "/admin";
        router.push(targetUrl);
      } else {
        const err = res.error || "Failed to update password. Please try again.";
        setErrorMessage(err);
        toast.error(err);
      }
    } catch (err: any) {
      const msg = err?.message || "An unexpected error occurred.";
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <PublicShell>
      <div className="flex-1 flex items-center justify-center p-4 sm:p-6 bg-slate-50/50">
        <div className="w-full max-w-lg">
          <Card className="border-border shadow-elevation-2 bg-white">
            <CardHeader className="text-center space-y-2">
              <div className="mx-auto h-12 w-12 rounded-full bg-teal-100 border border-teal-200 flex items-center justify-center text-teal-800 shadow-xs">
                <KeyRound className="h-6 w-6 text-teal-700" />
              </div>
              <CardTitle as="h1" className="text-2xl font-extrabold text-slate-900 tracking-tight">
                Set Your Permanent Password
              </CardTitle>
              <CardDescription className="text-sm text-slate-600 max-w-sm mx-auto leading-relaxed">
                Your account was provisioned with a temporary access password.
                You must establish a secure permanent password before accessing municipal services.
              </CardDescription>
            </CardHeader>

            <form onSubmit={handleSubmit}>
              <CardContent className="space-y-4">
                {errorMessage && (
                  <div className="p-3.5 rounded-md border border-destructive/30 bg-destructive/10 text-xs text-destructive font-medium flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <p className="leading-relaxed">{errorMessage}</p>
                  </div>
                )}

                {/* New Password Input */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="new-password"
                    className="text-xs font-semibold text-slate-700 flex items-center justify-between"
                  >
                    <span>New Permanent Password</span>
                    {newPassword && (
                      <span className={`text-[11px] font-bold ${
                        strengthScore >= 3 ? "text-emerald-700" : "text-amber-700"
                      }`}>
                        {strengthLabel}
                      </span>
                    )}
                  </label>
                  <div className="relative">
                    <Input
                      id="new-password"
                      type={showNewPassword ? "text" : "password"}
                      placeholder="Enter your new secure password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      disabled={isLoading}
                      className="pr-10 text-sm"
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 focus:outline-none"
                      tabIndex={-1}
                    >
                      {showNewPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>

                  {/* Password Strength Meter Bar */}
                  {newPassword && (
                    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden mt-1">
                      <div
                        className={`h-full transition-all duration-300 ${strengthColor}`}
                        style={{ width: `${(strengthScore / 4) * 100}%` }}
                      />
                    </div>
                  )}
                </div>

                {/* Confirm Password Input */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="confirm-password"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Confirm Permanent Password
                  </label>
                  <div className="relative">
                    <Input
                      id="confirm-password"
                      type={showConfirmPassword ? "text" : "password"}
                      placeholder="Re-enter your new password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      disabled={isLoading}
                      className="pr-10 text-sm"
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 focus:outline-none"
                      tabIndex={-1}
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Real-time Password Policy Checklist */}
                <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-slate-600" />
                    <span>Security Policy Requirements</span>
                  </h4>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                    <li className="flex items-center gap-1.5">
                      {checks.minLength ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <X className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      )}
                      <span className={checks.minLength ? "text-emerald-900 font-medium" : "text-slate-600"}>
                        At least 8 characters
                      </span>
                    </li>

                    <li className="flex items-center gap-1.5">
                      {checks.hasUpper ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <X className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      )}
                      <span className={checks.hasUpper ? "text-emerald-900 font-medium" : "text-slate-600"}>
                        Uppercase letter (A-Z)
                      </span>
                    </li>

                    <li className="flex items-center gap-1.5">
                      {checks.hasLower ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <X className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      )}
                      <span className={checks.hasLower ? "text-emerald-900 font-medium" : "text-slate-600"}>
                        Lowercase letter (a-z)
                      </span>
                    </li>

                    <li className="flex items-center gap-1.5">
                      {checks.hasDigit ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <X className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      )}
                      <span className={checks.hasDigit ? "text-emerald-900 font-medium" : "text-slate-600"}>
                        Numeric digit (0-9)
                      </span>
                    </li>

                    <li className="flex items-center gap-1.5">
                      {checks.hasSymbol ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <X className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      )}
                      <span className={checks.hasSymbol ? "text-emerald-900 font-medium" : "text-slate-600"}>
                        Special symbol (!@#$%...)
                      </span>
                    </li>

                    <li className="flex items-center gap-1.5">
                      {checks.matches ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <X className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      )}
                      <span className={checks.matches ? "text-emerald-900 font-medium" : "text-slate-600"}>
                        Passwords match
                      </span>
                    </li>
                  </ul>
                </div>
              </CardContent>

              <CardFooter className="pt-2">
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={isLoading}
                  disabled={!allPassed || isLoading}
                  className="w-full gap-2 min-h-[44px] bg-teal-700 hover:bg-teal-800"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>Establish Password & Activate Account</span>
                </Button>
              </CardFooter>
            </form>
          </Card>
        </div>
      </div>
    </PublicShell>
  );
}
