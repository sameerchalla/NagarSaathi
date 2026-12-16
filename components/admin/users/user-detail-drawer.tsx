"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Shield,
  UserCheck,
  CheckCircle2,
  Clock,
  AlertCircle,
  Copy,
  Check,
  Edit2,
  Save,
  X,
  RotateCcw,
  KeyRound,
  ShieldAlert,
  MapPin,
  History,
  Loader2,
  Info,
} from "lucide-react";
import { toast } from "sonner";
import { formatAbsoluteDateTime, formatRelativeTime } from "@/lib/utils";
import { getCategoriesAndZones } from "@/actions/grievances";
import {
  updateStaffProfile,
  updateOfficerJurisdictions,
  resetTemporaryPassword,
  reactivateAccount,
  getAccountAuditTrail,
} from "@/actions/admin-provisioning";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";

export interface UserDetailDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  user: any | null;
  onUserUpdated: () => void;
  onResetPasswordSuccess: (data: {
    tempPassword: string;
    userName: string;
    userEmail: string;
    isReset: boolean;
  }) => void;
  onOpenSuspendDialog: (user: any) => void;
}

export function UserDetailDrawer({
  isOpen,
  onClose,
  user,
  onUserUpdated,
  onResetPasswordSuccess,
  onOpenSuspendDialog,
}: UserDetailDrawerProps) {
  // Editing Name State
  const [isEditingName, setIsEditingName] = useState(false);
  const [editedName, setEditedName] = useState("");
  const [isSavingName, setIsSavingName] = useState(false);

  // Editing Jurisdictions State
  const [isEditingZones, setIsEditingZones] = useState(false);
  const [availableZones, setAvailableZones] = useState<string[]>([]);
  const [selectedZones, setSelectedZones] = useState<string[]>([]);
  const [loadingZones, setLoadingZones] = useState(false);
  const [isSavingZones, setIsSavingZones] = useState(false);

  // Privileged Actions State
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [isReactivating, setIsReactivating] = useState(false);
  const [pendingConfirmAction, setPendingConfirmAction] = useState<
    "reset_password" | "reactivate" | null
  >(null);

  // Audit Trail State
  const [auditEntries, setAuditEntries] = useState<any[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  // User ID Copy State
  const [copiedId, setCopiedId] = useState(false);

  // Initialize data on user change
  useEffect(() => {
    if (user) {
      setEditedName(user.name || "");
      setSelectedZones(user.zones || []);
      setIsEditingName(false);
      setIsEditingZones(false);
    }
  }, [user]);

  // Load audit trail
  const loadAuditTrail = useCallback(async (userId: string) => {
    setLoadingAudit(true);
    try {
      const res = await getAccountAuditTrail(userId);
      setAuditEntries(res.entries || []);
    } catch (err) {
      console.error("[UserDetailDrawer] Failed to load audit trail:", err);
      setAuditEntries([]);
    } finally {
      setLoadingAudit(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen && user?.id) {
      loadAuditTrail(user.id);
    }
  }, [isOpen, user?.id, loadAuditTrail]);

  // Load available zones when entering zone edit mode
  const handleStartEditZones = async () => {
    setIsEditingZones(true);
    setLoadingZones(true);
    try {
      const res = await getCategoriesAndZones();

      if (!res.ok) {
        console.error("[UserDetailDrawer] Failed to fetch zones:", res.error?.message);
        setAvailableZones([]);
      } else {
        setAvailableZones((res.data?.zones || []).map((z) => z.name));
      }
    } catch (err) {
      console.error("[UserDetailDrawer] Error loading zones:", err);
      setAvailableZones([]);
    } finally {
      setLoadingZones(false);
    }
  };

  const toggleZone = (zoneName: string) => {
    setSelectedZones((prev) =>
      prev.includes(zoneName)
        ? prev.filter((z) => z !== zoneName)
        : [...prev, zoneName]
    );
  };

  const handleCopyId = async () => {
    if (!user?.id) return;
    try {
      await navigator.clipboard.writeText(user.id);
      setCopiedId(true);
      toast.success("User ID copied to clipboard");
      setTimeout(() => setCopiedId(false), 2000);
    } catch {
      toast.error("Failed to copy user ID");
    }
  };

  // Save Name
  const handleSaveName = async () => {
    if (!user) return;
    const trimmed = editedName.trim();
    if (!trimmed || trimmed.length < 2) {
      toast.error("Name must be at least 2 characters long.");
      return;
    }

    setIsSavingName(true);
    try {
      const res = await updateStaffProfile(user.id, { name: trimmed });
      if (res.success) {
        toast.success("Profile name updated successfully.");
        setIsEditingName(false);
        onUserUpdated();
        loadAuditTrail(user.id);
      } else {
        toast.error(res.error || "Failed to update profile name.");
      }
    } catch (err: any) {
      toast.error(err?.message || "An unexpected error occurred.");
    } finally {
      setIsSavingName(false);
    }
  };

  // Save Jurisdictions
  const handleSaveZones = async () => {
    if (!user) return;
    setIsSavingZones(true);
    try {
      const res = await updateOfficerJurisdictions(user.id, selectedZones);
      if (res.success) {
        toast.success("Officer jurisdictions updated successfully.");
        setIsEditingZones(false);
        onUserUpdated();
        loadAuditTrail(user.id);
      } else {
        toast.error(res.error || "Failed to update jurisdictions.");
      }
    } catch (err: any) {
      toast.error(err?.message || "An unexpected error occurred.");
    } finally {
      setIsSavingZones(false);
    }
  };

  // Reset Password (opens accessible Radix ConfirmDialog)
  const handleResetPassword = () => {
    if (!user) return;
    if (user.status === "suspended") {
      toast.error("Cannot reset password for a suspended account. Reactivate the account first.");
      return;
    }

    setPendingConfirmAction("reset_password");
  };

  // Reactivate Account (opens accessible Radix ConfirmDialog)
  const handleReactivate = () => {
    if (!user) return;
    setPendingConfirmAction("reactivate");
  };

  const handleExecuteConfirmAction = async () => {
    if (!user || !pendingConfirmAction) return;

    if (pendingConfirmAction === "reset_password") {
      setIsResettingPassword(true);
      try {
        const res = await resetTemporaryPassword(user.id);
        if (res.success && res.tempPassword) {
          toast.success("New temporary password generated successfully.");
          setPendingConfirmAction(null);
          onResetPasswordSuccess({
            tempPassword: res.tempPassword,
            userName: user.name,
            userEmail: user.email,
            isReset: true,
          });
          onUserUpdated();
          loadAuditTrail(user.id);
        } else {
          toast.error(res.error || "Failed to reset temporary password.");
        }
      } catch (err: any) {
        toast.error(err?.message || "An unexpected error occurred.");
      } finally {
        setIsResettingPassword(false);
      }
      return;
    }

    setIsReactivating(true);
    try {
      const res = await reactivateAccount(user.id);
      if (res.success) {
        toast.success(`Account for ${user.name} has been reactivated.`);
        setPendingConfirmAction(null);
        onUserUpdated();
        loadAuditTrail(user.id);
      } else {
        toast.error(res.error || "Failed to reactivate account.");
      }
    } catch (err: any) {
      toast.error(err?.message || "An unexpected error occurred.");
    } finally {
      setIsReactivating(false);
    }
  };

  if (!user) return null;

  const isOfficer = user.role === "staff";
  const isAdmin = user.role === "admin";
  const isSuspended = user.status === "suspended";
  const isPending =
    user.status === "pending_first_login" || user.must_change_password;

  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-xl p-0 flex flex-col h-full bg-white"
      >
        {/* Drawer Header */}
        <div className="p-6 border-b border-slate-100 bg-slate-50/70">
          <SheetHeader className="text-left space-y-1">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-full bg-slate-200 border border-slate-300 flex items-center justify-center font-bold text-slate-800 text-base shadow-xs shrink-0">
                {(user.name || user.email || "?").charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <SheetTitle className="text-xl font-extrabold text-slate-900 truncate">
                  {user.name}
                </SheetTitle>
                <SheetDescription className="text-xs text-slate-500 font-mono truncate mt-0.5">
                  {user.email}
                </SheetDescription>
              </div>
            </div>

            {/* Badges Bar */}
            <div className="flex flex-wrap items-center gap-2 pt-2">
              {/* Role Badge */}
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider border ${
                  isAdmin
                    ? "bg-indigo-100 text-indigo-800 border-indigo-300"
                    : isOfficer
                    ? "bg-teal-100 text-teal-800 border-teal-300"
                    : "bg-slate-100 text-slate-800 border-slate-300"
                }`}
              >
                {isAdmin ? (
                  <>
                    <Shield className="h-3 w-3" />
                    <span>Administrator</span>
                  </>
                ) : isOfficer ? (
                  <>
                    <UserCheck className="h-3 w-3" />
                    <span>Staff Officer</span>
                  </>
                ) : (
                  <span>{user.role}</span>
                )}
              </span>

              {/* Status Badge */}
              {isSuspended ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider border bg-rose-100 text-rose-800 border-rose-300">
                  <AlertCircle className="h-3.5 w-3.5 text-rose-600" />
                  <span>Suspended</span>
                </span>
              ) : isPending ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider border bg-amber-100 text-amber-800 border-amber-300">
                  <Clock className="h-3.5 w-3.5 text-amber-600" />
                  <span>Pending First Login</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider border bg-emerald-100 text-emerald-800 border-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Active</span>
                </span>
              )}
            </div>
          </SheetHeader>
        </div>

        {/* Scrollable Drawer Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Account Metadata Details */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Account Metadata
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-500 block">User ID</span>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="font-mono text-slate-800 text-[11px] truncate">
                    {user.id}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyId}
                    className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors"
                    title="Copy User ID"
                  >
                    {copiedId ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <span className="text-slate-500 block">Provisioned Date</span>
                <span className="text-slate-800 font-medium block mt-0.5">
                  {user.created_at ? formatAbsoluteDateTime(user.created_at) : "Unknown"}
                </span>
              </div>

              <div>
                <span className="text-slate-500 block">First Login</span>
                <span className="text-slate-800 font-medium block mt-0.5">
                  {user.first_login_at ? (
                    formatAbsoluteDateTime(user.first_login_at)
                  ) : (
                    <span className="italic text-amber-700">Pending first login</span>
                  )}
                </span>
              </div>

              <div>
                <span className="text-slate-500 block">Authentication Mode</span>
                <span className="text-slate-800 font-medium block mt-0.5">
                  Password-only (Offline)
                </span>
              </div>
            </div>

            {/* Suspension Info if Suspended */}
            {isSuspended && (
              <div className="mt-3 pt-3 border-t border-rose-100 bg-rose-50/50 -mx-4 -mb-4 p-4 rounded-b-lg text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-rose-900">
                  <AlertCircle className="h-4 w-4 text-rose-600" />
                  <span>Account Suspended</span>
                </div>
                {user.suspended_at && (
                  <p className="text-rose-800">
                    Suspended on {formatAbsoluteDateTime(user.suspended_at)}
                  </p>
                )}
                {user.suspended_by && (
                  <p className="text-rose-700 font-mono text-[11px]">
                    Suspended by admin: {user.suspended_by}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Permitted Profile Edit (Full Name) */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Staff Profile
              </h4>
              {!isEditingName && (
                <button
                  type="button"
                  onClick={() => setIsEditingName(true)}
                  className="text-xs text-primary hover:text-primary-hover font-semibold flex items-center gap-1"
                >
                  <Edit2 className="h-3 w-3" />
                  <span>Edit Name</span>
                </button>
              )}
            </div>

            {isEditingName ? (
              <div className="space-y-2">
                <Input
                  type="text"
                  value={editedName}
                  onChange={(e) => setEditedName(e.target.value)}
                  placeholder="Full Name"
                  disabled={isSavingName}
                  className="text-sm"
                />
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditedName(user.name);
                      setIsEditingName(false);
                    }}
                    disabled={isSavingName}
                  >
                    <X className="h-3.5 w-3.5 mr-1" />
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={handleSaveName}
                    isLoading={isSavingName}
                  >
                    <Save className="h-3.5 w-3.5 mr-1" />
                    Save
                  </Button>
                </div>
              </div>
            ) : (
              <div className="text-sm font-semibold text-slate-900">
                {user.name}
              </div>
            )}
          </div>

          {/* Officer Municipal Jurisdictions */}
          {isOfficer && (
            <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-teal-600" />
                  <span>Assigned Municipal Jurisdictions</span>
                </h4>
                {!isEditingZones && (
                  <button
                    type="button"
                    onClick={handleStartEditZones}
                    className="text-xs text-teal-700 hover:text-teal-900 font-semibold flex items-center gap-1"
                  >
                    <Edit2 className="h-3 w-3" />
                    <span>Edit Jurisdictions</span>
                  </button>
                )}
              </div>

              {isEditingZones ? (
                <div className="space-y-3">
                  {loadingZones ? (
                    <div className="p-4 flex items-center justify-center gap-2 text-xs text-slate-500 bg-slate-50 rounded-md">
                      <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
                      <span>Loading available municipal zones...</span>
                    </div>
                  ) : availableZones.length === 0 ? (
                    <div className="p-3 rounded-md border border-slate-200 bg-slate-50 text-slate-700 text-xs flex items-start gap-2">
                      <Info className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                      <p className="leading-relaxed">
                        No municipal zones have been configured yet; officers will have unassigned jurisdiction until zones are configured.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto p-1">
                      {availableZones.map((zoneName) => {
                        const isSelected = selectedZones.includes(zoneName);
                        return (
                          <button
                            key={zoneName}
                            type="button"
                            onClick={() => toggleZone(zoneName)}
                            className={`flex items-center justify-between px-3 py-1.5 rounded-md border text-xs font-medium transition-all text-left ${
                              isSelected
                                ? "bg-teal-50 border-teal-500 text-teal-900 shadow-2xs"
                                : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            <span className="truncate">{zoneName}</span>
                            {isSelected && (
                              <Check className="h-3 w-3 text-teal-700 shrink-0 ml-1" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSelectedZones(user.zones || []);
                        setIsEditingZones(false);
                      }}
                      disabled={isSavingZones}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={handleSaveZones}
                      isLoading={isSavingZones}
                      className="bg-teal-700 hover:bg-teal-800"
                    >
                      <Save className="h-3.5 w-3.5 mr-1" />
                      Save Jurisdictions
                    </Button>
                  </div>
                </div>
              ) : (
                <div>
                  {(user.zones && user.zones.length > 0) ? (
                    <div className="flex flex-wrap gap-1.5">
                      {user.zones.map((zone: string) => (
                        <span
                          key={zone}
                          className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium bg-teal-50 text-teal-800 border border-teal-200"
                        >
                          {zone}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 italic">
                      Unassigned (no municipal zone assignments)
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {isAdmin && (
            <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-1 text-xs">
              <h4 className="font-bold text-slate-900 uppercase tracking-wider">
                Administrative Jurisdiction
              </h4>
              <p className="text-slate-600">
                Administrators hold unrestricted, global operational jurisdiction across all municipal wards and platform configurations.
              </p>
            </div>
          )}

          {/* Privileged Lifecycle Actions */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 text-indigo-600" />
              <span>Privileged Account Actions</span>
            </h4>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              {/* Reset Temporary Password */}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleResetPassword}
                isLoading={isResettingPassword}
                disabled={isSuspended || isResettingPassword}
                className="flex-1 gap-1.5 justify-center text-xs"
                title={
                  isSuspended
                    ? "Reactivate the account before resetting password."
                    : "Generate new temporary password for offline delivery."
                }
              >
                <KeyRound className="h-3.5 w-3.5 text-slate-600" />
                <span>Issue New Temp Password</span>
              </Button>

              {/* Suspend or Reactivate */}
              {isSuspended ? (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleReactivate}
                  isLoading={isReactivating}
                  className="flex-1 gap-1.5 justify-center text-xs bg-emerald-600 hover:bg-emerald-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reactivate Account</span>
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => onOpenSuspendDialog(user)}
                  className="flex-1 gap-1.5 justify-center text-xs"
                >
                  <AlertCircle className="h-3.5 w-3.5" />
                  <span>Suspend Account</span>
                </Button>
              )}
            </div>
          </div>

          {/* Tamper-Resistant Audit Trail */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <History className="h-3.5 w-3.5 text-slate-600" />
                <span>Account Audit History</span>
              </h4>
              <span className="text-[11px] text-slate-400 font-mono">
                {auditEntries.length} record(s)
              </span>
            </div>

            {loadingAudit ? (
              <div className="p-4 flex items-center justify-center gap-2 text-xs text-slate-500 bg-slate-50 rounded-md">
                <Loader2 className="h-4 w-4 animate-spin text-slate-600" />
                <span>Loading audit trail...</span>
              </div>
            ) : auditEntries.length === 0 ? (
              <p className="text-xs text-slate-500 italic p-3 bg-slate-50 rounded-md">
                No recorded audit entries for this account.
              </p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {auditEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-2.5 rounded-md border border-slate-100 bg-slate-50 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900 uppercase text-[11px] tracking-wide">
                        {entry.action.replace(/_/g, " ")}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {formatRelativeTime(entry.created_at)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>Actor: {entry.actor_name || "System"}</span>
                      <span>{formatAbsoluteDateTime(entry.created_at)}</span>
                    </div>
                    {entry.metadata && Object.keys(entry.metadata).length > 0 && (
                      <div className="text-[10px] text-slate-600 font-mono bg-white p-1.5 rounded border border-slate-200/60 truncate">
                        {JSON.stringify(entry.metadata)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </SheetContent>

      <ConfirmDialog
        isOpen={!!pendingConfirmAction}
        onClose={() => {
          if (!isResettingPassword && !isReactivating) {
            setPendingConfirmAction(null);
          }
        }}
        onConfirm={handleExecuteConfirmAction}
        isLoading={isResettingPassword || isReactivating}
        title={
          pendingConfirmAction === "reset_password"
            ? "Issue New Temporary Password"
            : "Reactivate User Account"
        }
        description={
          pendingConfirmAction === "reset_password"
            ? `Issue a new one-time temporary password for ${user.name}? The user will be required to change it on next sign-in.`
            : `Reactivate account for ${user.name}? The user will regain access immediately.`
        }
        confirmLabel={
          pendingConfirmAction === "reset_password"
            ? "Issue Temp Password"
            : "Reactivate Account"
        }
        variant="primary"
      />
    </Sheet>
  );
}
