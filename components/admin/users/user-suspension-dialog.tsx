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
import { Textarea } from "@/components/ui/textarea";
import { AlertTriangle, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { suspendAccount } from "@/actions/admin-provisioning";

export interface UserSuspensionDialogProps {
  isOpen: boolean;
  onClose: () => void;
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
  } | null;
  onSuccess: () => void;
}

export function UserSuspensionDialog({
  isOpen,
  onClose,
  user,
  onSuccess,
}: UserSuspensionDialogProps) {
  const [reason, setReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleClose = () => {
    setReason("");
    setErrorMessage(null);
    setIsSubmitting(false);
    onClose();
  };

  const handleSuspend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    if (!reason.trim()) {
      setErrorMessage("Please provide a reason for account suspension.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await suspendAccount(user.id, reason.trim());

      if (res.success) {
        toast.success(`Account for ${user.name} has been suspended.`);
        handleClose();
        onSuccess();
      } else {
        const error = res.error || "Failed to suspend account.";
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

  if (!user) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSuspend} className="space-y-4">
          <DialogHeader>
            <div className="flex items-center gap-2 text-rose-600 mb-1">
              <AlertTriangle className="h-5 w-5" />
              <DialogTitle>Suspend Account</DialogTitle>
            </div>
            <DialogDescription>
              Are you sure you want to suspend access for this staff or administrator account?
            </DialogDescription>
          </DialogHeader>

          {/* User Info Card */}
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-slate-500">Name:</span>
              <span className="font-semibold text-slate-900">{user.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Email:</span>
              <span className="font-mono text-slate-800">{user.email}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Role:</span>
              <span className="uppercase font-semibold text-slate-700">{user.role}</span>
            </div>
          </div>

          {/* Security Notice */}
          <div className="p-3 rounded-md border border-rose-200 bg-rose-50/60 text-xs text-rose-900 space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
              Immediate Session Revocation
            </p>
            <p className="text-rose-800 leading-relaxed pl-5.5">
              Suspended users are immediately denied access across all active sessions,
              API routes, and database operations.
              {user.role === "admin" && (
                <strong className="block mt-1 text-rose-950">
                  Note: The system strictly protects against suspending the last remaining active administrator.
                </strong>
              )}
            </p>
          </div>

          {/* Error Message */}
          {errorMessage && (
            <div className="p-3 rounded-md border border-destructive/30 bg-destructive/10 text-xs text-destructive font-medium">
              {errorMessage}
            </div>
          )}

          {/* Suspension Reason Input */}
          <div className="space-y-1.5">
            <label
              htmlFor="suspension-reason"
              className="text-xs font-semibold text-slate-700"
            >
              Reason for Suspension <span className="text-destructive">*</span>
            </label>
            <Textarea
              id="suspension-reason"
              placeholder="e.g. Municipal transfer, disciplinary review, role transition..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              required
              className="text-sm"
              disabled={isSubmitting}
            />
          </div>

          <DialogFooter className="pt-2 sm:justify-end gap-2">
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
              variant="destructive"
              isLoading={isSubmitting}
              className="gap-2"
            >
              Suspend Account
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
