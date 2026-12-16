"use client";

import React, { useState, useEffect } from "react";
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
import { UserCheck, Info, MapPin, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { getCategoriesAndZones } from "@/actions/grievances";
import { provisionOfficer } from "@/actions/admin-provisioning";

export interface ProvisionOfficerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (data: {
    tempPassword: string;
    user?: any;
    name: string;
    email: string;
  }) => void;
}

export function ProvisionOfficerModal({
  isOpen,
  onClose,
  onSuccess,
}: ProvisionOfficerModalProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [availableZones, setAvailableZones] = useState<string[]>([]);
  const [selectedZones, setSelectedZones] = useState<string[]>([]);
  const [loadingZones, setLoadingZones] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Fetch zones on open from authoritative getCategoriesAndZones Server Action
  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    async function fetchZones() {
      setLoadingZones(true);
      try {
        const res = await getCategoriesAndZones();

        if (!res.ok) {
          console.error("[ProvisionOfficerModal] Failed to load zones:", res.error?.message);
          if (isMounted) setAvailableZones([]);
        } else if (isMounted) {
          setAvailableZones((res.data?.zones || []).map((z) => z.name));
        }
      } catch (err) {
        console.error("[ProvisionOfficerModal] Unexpected error loading zones:", err);
        if (isMounted) setAvailableZones([]);
      } finally {
        if (isMounted) setLoadingZones(false);
      }
    }

    fetchZones();

    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  const handleClose = () => {
    setName("");
    setEmail("");
    setSelectedZones([]);
    setErrorMessage(null);
    setIsSubmitting(false);
    onClose();
  };

  const toggleZone = (zoneName: string) => {
    setSelectedZones((prev) =>
      prev.includes(zoneName)
        ? prev.filter((z) => z !== zoneName)
        : [...prev, zoneName]
    );
  };

  const handleSelectAllZones = () => {
    if (selectedZones.length === availableZones.length) {
      setSelectedZones([]);
    } else {
      setSelectedZones([...availableZones]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedName || trimmedName.length < 2) {
      setErrorMessage("Please enter a valid staff officer name (minimum 2 characters).");
      return;
    }

    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setErrorMessage("Please enter a valid municipal email address.");
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await provisionOfficer({
        name: trimmedName,
        email: trimmedEmail,
        zoneNames: selectedZones,
      });

      if (res.success && res.tempPassword) {
        toast.success(`Staff officer ${trimmedName} provisioned successfully.`);
        onSuccess({
          tempPassword: res.tempPassword,
          user: res.user,
          name: trimmedName,
          email: trimmedEmail,
        });
        handleClose();
      } else {
        const error = res.error || "Failed to provision staff officer.";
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
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <div className="flex items-center gap-2 text-teal-700 mb-1">
              <UserCheck className="h-5 w-5" />
              <DialogTitle>Provision Staff Officer</DialogTitle>
            </div>
            <DialogDescription>
              Create a municipal officer account with designated zone jurisdictions and single-use temporary password.
            </DialogDescription>
          </DialogHeader>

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
                placeholder="e.g. Officer Sunita Sharma"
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
                placeholder="e.g. sunita.sharma@ward4.gov.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={isSubmitting}
                className="mt-1 text-sm"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Password-only authentication. No automated email invitation will be transmitted.
              </p>
            </div>

            {/* Zone Jurisdiction Assignment */}
            <div className="pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-teal-600" />
                  <span>Assigned Municipal Jurisdictions</span>
                </label>
                {availableZones.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSelectAllZones}
                    className="text-xs text-teal-700 hover:text-teal-900 font-semibold"
                  >
                    {selectedZones.length === availableZones.length
                      ? "Deselect All"
                      : "Select All"}
                  </button>
                )}
              </div>

              {loadingZones ? (
                <div className="p-4 flex items-center justify-center gap-2 text-xs text-slate-500 bg-slate-50 rounded-md">
                  <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
                  <span>Loading municipal zones...</span>
                </div>
              ) : availableZones.length === 0 ? (
                /* Feature F16: Graceful empty zones handling */
                <div className="p-3.5 rounded-md border border-slate-200 bg-slate-50 text-slate-700 text-xs flex items-start gap-2.5">
                  <Info className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    No municipal zones have been configured yet; officers will have unassigned jurisdiction until zones are configured.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto p-1">
                  {availableZones.map((zoneName) => {
                    const isSelected = selectedZones.includes(zoneName);
                    return (
                      <button
                        key={zoneName}
                        type="button"
                        onClick={() => toggleZone(zoneName)}
                        className={`flex items-center justify-between px-3 py-2 rounded-md border text-xs font-medium transition-all text-left ${
                          isSelected
                            ? "bg-teal-50 border-teal-500 text-teal-900 shadow-2xs"
                            : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <span className="truncate">{zoneName}</span>
                        {isSelected && (
                          <Check className="h-3.5 w-3.5 text-teal-700 shrink-0 ml-1.5" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
              {availableZones.length > 0 && (
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Selected: {selectedZones.length} of {availableZones.length} zone(s)
                </p>
              )}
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
              className="gap-2 bg-teal-700 hover:bg-teal-800"
            >
              <UserCheck className="h-4 w-4" />
              <span>Provision Officer</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
