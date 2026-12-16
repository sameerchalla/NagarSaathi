"use client";

import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ShieldAlert, ShieldCheck, Lock, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { provisionAdmin } from "@/actions/admin-provisioning";

export interface ProvisionAdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (data: {
    tempPassword: string;
    user?: any;
    name: string;
    email: string;
  }) => void;
}

export function ProvisionAdminModal({
  isOpen,
  onClose,
  onSuccess,
}: ProvisionAdminModalProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [reauthPassword, setReauthPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleClose = () => {
    setName("");
    setEmail("");
    setReauthPassword("");
    setShowPassword(false);
    setErrorMessage(null);
    setIsSubmitting(false);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedName || trimmedName.length < 2) {
      setErrorMessage("Please enter a valid administrator name (minimum 2 characters).");
      return;
    }

    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setErrorMessage("Please enter a valid official email address.");
      return;
    }

    if (!reauthPassword) {
      setErrorMessage("Please enter your current administrator password to authorize this action.");
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await provisionAdmin({
        name: trimmedName,
        email: trimmedEmail,
        reauthPassword,
      });

      if (res.success && res.tempPassword) {
        toast.success(`Administrator ${trimmedName} provisioned successfully.`);
        onSuccess({
          tempPassword: res.tempPassword,
          user: res.user,
          name: trimmedName,
          email: trimmedEmail,
        });
        handleClose();
      } else {
        const error = res.error || "Failed to provision administrator.";
        setErrorMessage(error);
        toast.error(error);
      }
    } catch (err: any) {
      const msg = err?.message || "An unexpected error occurred.";
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <div className="flex items-center gap-2 text-indigo-700 mb-1">
              <ShieldCheck className="h-5 w-5" />
              <DialogTitle>Provision Administrator</DialogTitle>
            </div>
            <DialogDescription>
              Create an administrative user with full municipal system privileges and offline credentials.
            </DialogDescription>
          </DialogHeader>

          {/* Security Notice Banner */}
          <div className="p-3.5 rounded-md border border-rose-300 bg-rose-50 text-rose-950 text-xs space-y-1.5">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-rose-950">
                  Elevated Privilege Warning & Mandatory Re-authentication
                </p>
                <p className="text-rose-900 leading-relaxed mt-0.5">
                  Warning: Administrators have unrestricted access to municipal data, staff
                  jurisdictions, and security configurations. Creating an administrator requires
                  your administrative password reauthentication.
                </p>
              </div>
            </div>
          </div>

          {errorMessage && (
            <div className="p-3 rounded-md border border-destructive/30 bg-destructive/10 text-xs text-destructive font-medium">
              {errorMessage}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-slate-700">
                Full Name <span className="text-destructive">*</span>
              </label>
              <Input
                type="text"
                placeholder="e.g. Anand Varma"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                disabled={isSubmitting}
                className="mt-1 text-sm"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">
                Official Email Address <span className="text-destructive">*</span>
              </label>
              <Input
                type="email"
                placeholder="e.g. anand.varma@nagarsaathi.gov.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={isSubmitting}
                className="mt-1 text-sm"
              />
            </div>

            {/* Reauthentication Password */}
            <div className="pt-2 border-t border-slate-100">
              <label className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-indigo-600" />
                <span>Your Administrator Password (Re-authentication) <span className="text-destructive">*</span></span>
              </label>
              <div className="relative mt-1">
                <Input
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your current login password"
                  value={reauthPassword}
                  onChange={(e) => setReauthPassword(e.target.value)}
                  required
                  disabled={isSubmitting}
                  className="pr-10 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 focus:outline-none"
                  tabIndex={-1}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Required by server policy to verify administrator authorization before issuing administrative credentials.
              </p>
            </div>
          </div>

          <DialogFooter className="pt-3 border-t border-slate-100 sm:justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isSubmitting}
              className="gap-2 bg-indigo-700 hover:bg-indigo-800"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Authorize & Provision Admin</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
