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
import { AlertTriangle, Copy, Check, ShieldCheck, KeyRound } from "lucide-react";
import { toast } from "sonner";

export interface TempPasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  tempPassword: string;
  userName?: string;
  userEmail?: string;
  isReset?: boolean;
}

export function TempPasswordModal({
  isOpen,
  onClose,
  tempPassword,
  userName,
  userEmail,
  isReset = false,
}: TempPasswordModalProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!tempPassword) return;
    try {
      await navigator.clipboard.writeText(tempPassword);
      setCopied(true);
      toast.success("Temporary password copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Failed to copy password to clipboard");
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2 text-primary mb-1">
            <KeyRound className="h-5 w-5" />
            <DialogTitle>
              {isReset ? "New Temporary Password" : "One-Time Temporary Password"}
            </DialogTitle>
          </div>
          <DialogDescription>
            {isReset
              ? `A new temporary password has been generated for ${userName || userEmail || "this user"}.`
              : `Account created for ${userName || userEmail || "the user"}. Provide these credentials for first login.`}
          </DialogDescription>
        </DialogHeader>

        {/* Security Alert Banner */}
        <div className="p-4 rounded-md border border-amber-300 bg-amber-50 text-amber-900 text-sm space-y-2">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-amber-950">
                Offline Delivery Required
              </p>
              <p className="text-xs text-amber-900 mt-1 leading-relaxed">
                This temporary password will be shown <strong>ONLY ONCE</strong>.
                Copy and securely convey it to the user via authorized offline
                channels. It cannot be recovered once dismissed.
              </p>
            </div>
          </div>
        </div>

        {/* Account Details Context */}
        {(userName || userEmail) && (
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
            {userName && (
              <div className="flex justify-between">
                <span className="text-slate-500">Name:</span>
                <span className="font-semibold text-slate-800">{userName}</span>
              </div>
            )}
            {userEmail && (
              <div className="flex justify-between">
                <span className="text-slate-500">Email:</span>
                <span className="font-mono text-slate-800">{userEmail}</span>
              </div>
            )}
          </div>
        )}

        {/* Temporary Password Display Box */}
        <div className="space-y-2">
          <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
            Temporary Password
          </label>
          <div className="flex items-center justify-between rounded-lg border-2 border-slate-800 bg-slate-900 px-4 py-3 shadow-inner">
            <span
              className="font-mono text-lg font-bold tracking-widest text-emerald-400 select-all"
              data-testid="temp-password-display"
            >
              {tempPassword}
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleCopy}
              className="gap-1.5 bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-700 h-9 px-3"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-400" />
                  <span className="text-xs text-emerald-400 font-bold">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span className="text-xs">Copy</span>
                </>
              )}
            </Button>
          </div>
        </div>

        <DialogFooter className="pt-2 sm:justify-end">
          <Button
            type="button"
            variant="primary"
            onClick={onClose}
            className="w-full sm:w-auto gap-2"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>I Have Recorded This Password</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
