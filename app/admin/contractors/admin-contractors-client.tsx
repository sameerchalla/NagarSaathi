"use client";

import React, { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { approveContractor, rejectContractor, getAdminContractors } from "@/actions/admin";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { VerificationBadge } from "@/components/grievances/bid-status-badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { CheckCircle2, HardHat, AlertTriangle } from "lucide-react";
import { formatRelativeTime, formatAbsoluteDateTime } from "@/lib/utils";
import { useRealtime } from "@/hooks/use-realtime";
import {
  type AdminContractorRecord,
  formatAdminContractorsList,
} from "./format";

export type { AdminContractorRecord };

export function AdminContractorsClient({
  initialContractors,
}: {
  initialContractors: AdminContractorRecord[];
}) {
  const router = useRouter();
  const [contractorsList, setContractorsList] = useState<AdminContractorRecord[]>(
    initialContractors
  );

  const [activeTab, setActiveTab] = useState("pending");
  const [selectedContractor, setSelectedContractor] = useState<AdminContractorRecord | null>(null);

  // Dialog states
  const [approveDialogOpen, setApproveDialogOpen] = useState(false);
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [rejectionError, setRejectionError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const res = await getAdminContractors();
      if (res.ok && res.data) {
        setContractorsList(formatAdminContractorsList(res.data.all || []));
      }
    } catch {
      // Keep existing state on transient error
    }
  }, []);

  // Realtime updates (skips when no Supabase JWT)
  useRealtime({
    table: "contractor_profiles",
    onReconcile: loadData,
  });

  const pendingContractors = contractorsList.filter((c) => c.status === "pending");
  const approvedContractors = contractorsList.filter((c) => c.status === "approved");
  const rejectedContractors = contractorsList.filter((c) => c.status === "rejected");

  const handleOpenApprove = (c: AdminContractorRecord) => {
    setSelectedContractor(c);
    setApproveDialogOpen(true);
  };

  const handleConfirmApprove = async () => {
    if (!selectedContractor) return;
    setIsProcessing(true);

    try {
      const res = await approveContractor({ contractorId: selectedContractor.id });
      if (res.ok) {
        await loadData();
        router.refresh();
      }
    } catch {
      // Handle error
    } finally {
      setIsProcessing(false);
      setApproveDialogOpen(false);
      setSelectedContractor(null);
    }
  };

  const handleOpenReject = (c: AdminContractorRecord) => {
    setSelectedContractor(c);
    setRejectionReason("");
    setRejectionError(null);
    setRejectDialogOpen(true);
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContractor) return;

    if (rejectionReason.trim().length < 10) {
      setRejectionError("A mandatory rejection reason of at least 10 characters is required.");
      return;
    }

    setIsProcessing(true);
    try {
      const res = await rejectContractor({
        contractorId: selectedContractor.id,
        reason: rejectionReason.trim(),
      });
      if (res.ok) {
        await loadData();
        router.refresh();
      }
    } catch {
      // Handle error
    } finally {
      setIsProcessing(false);
      setRejectDialogOpen(false);
      setSelectedContractor(null);
    }
  };

  const renderContractorTable = (
    list: AdminContractorRecord[],
    type: "pending" | "approved" | "rejected"
  ) => {
    if (list.length === 0) {
      return (
        <div className="p-12 text-center rounded-lg border border-dashed border-slate-300 bg-white">
          <HardHat className="h-10 w-10 text-slate-300 mx-auto mb-2" />
          <h3 className="text-base font-bold text-slate-800">
            No contractors in {type.toUpperCase()} status
          </h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
            {type === "pending"
              ? "All submitted contractor registrations have been vetted."
              : `There are currently no contractor profiles recorded as ${type}.`}
          </p>
        </div>
      );
    }

    return (
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-3.5 px-4">Business &amp; License</th>
                <th className="py-3.5 px-4">Trade</th>
                <th className="py-3.5 px-4">Coverage Zones</th>
                <th className="py-3.5 px-4">Submitted</th>
                {type === "rejected" && <th className="py-3.5 px-4">Rejection Reason</th>}
                {type === "approved" && <th className="py-3.5 px-4">Approved Date</th>}
                <th className="py-3.5 px-4 text-right">Verification Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3.5 px-4">
                    <div className="font-bold text-slate-900">{c.business_name}</div>
                    <div className="text-xs font-mono text-slate-500 mt-0.5">
                      {c.license_number}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 text-xs font-semibold text-slate-700 whitespace-nowrap">
                    {c.trade_category_name || "Civic Defect"}
                  </td>

                  <td className="py-3.5 px-4 text-xs text-slate-600 max-w-xs">
                    <div className="truncate">{c.preferred_zones?.join(", ")}</div>
                    <span className="text-[11px] text-slate-400">
                      ({c.preferred_zones?.length || 0} zones)
                    </span>
                  </td>

                  <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                    {formatRelativeTime(c.created_at)}
                  </td>

                  {type === "rejected" && (
                    <td className="py-3.5 px-4 text-xs text-rose-700 max-w-xs">
                      <p className="line-clamp-2">{c.rejection_reason}</p>
                    </td>
                  )}

                  {type === "approved" && (
                    <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                      {c.approved_at ? formatAbsoluteDateTime(c.approved_at) : "Pre-approved"}
                    </td>
                  )}

                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    {type === "pending" ? (
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenReject(c)}
                          className="text-xs text-destructive hover:bg-rose-50"
                        >
                          Reject
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => handleOpenApprove(c)}
                          className="text-xs font-bold gap-1 shadow-2xs"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Approve</span>
                        </Button>
                      </div>
                    ) : (
                      <VerificationBadge status={c.status as any} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile Stacked Card Reflow */}
        <div className="md:hidden divide-y divide-slate-100">
          {list.map((c) => (
            <div key={c.id} className="p-4 space-y-3 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-sm text-slate-900 break-words">
                    {c.business_name}
                  </div>
                  <div className="text-xs font-mono text-slate-500 mt-0.5 break-all">
                    {c.license_number}
                  </div>
                </div>
                <div className="shrink-0">
                  <VerificationBadge status={c.status as any} />
                </div>
              </div>

              <div className="text-xs text-slate-600 space-y-1">
                <div>
                  <span className="font-semibold text-slate-700">Trade:</span>{" "}
                  {c.trade_category_name || "Civic Defect"}
                </div>
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {c.preferred_zones?.map((z) => (
                    <span
                      key={z}
                      className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium"
                    >
                      {z}
                    </span>
                  ))}
                </div>
                {type === "rejected" && c.rejection_reason && (
                  <p className="text-rose-700 pt-1 break-words">
                    <strong>Reason:</strong> {c.rejection_reason}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
                <span>Submitted {formatRelativeTime(c.created_at)}</span>
                {type === "pending" && (
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenReject(c)}
                      className="text-xs text-destructive hover:bg-rose-50"
                    >
                      Reject
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => handleOpenApprove(c)}
                      className="text-xs font-bold gap-1"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Approve</span>
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 min-w-0">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          Contractor Verification Queue
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Review, approve, or reject municipal trade contractor registration credentials.
        </p>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="bg-slate-200/80 p-1">
          <TabsTrigger value="pending" className="gap-2 text-xs sm:text-sm">
            <span>Pending Vetting</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-500 text-white font-mono">
              {pendingContractors.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="approved" className="gap-2 text-xs sm:text-sm">
            <span>Approved History</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-slate-300 text-slate-700 font-mono">
              {approvedContractors.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="rejected" className="gap-2 text-xs sm:text-sm">
            <span>Rejected Records</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-slate-300 text-slate-700 font-mono">
              {rejectedContractors.length}
            </span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="pending" className="pt-2">
          {renderContractorTable(pendingContractors, "pending")}
        </TabsContent>

        <TabsContent value="approved" className="pt-2">
          {renderContractorTable(approvedContractors, "approved")}
        </TabsContent>

        <TabsContent value="rejected" className="pt-2">
          {renderContractorTable(rejectedContractors, "rejected")}
        </TabsContent>
      </Tabs>

      {/* Approve Confirmation Dialog */}
      <ConfirmDialog
        isOpen={approveDialogOpen}
        onClose={() => setApproveDialogOpen(false)}
        onConfirm={handleConfirmApprove}
        title="Approve Contractor Registration"
        description={`Are you sure you want to approve "${selectedContractor?.business_name}" (License: ${selectedContractor?.license_number}) for trade "${selectedContractor?.trade_category_name}"? This action unlocks matching municipal work orders and authorizes competitive bidding.`}
        confirmLabel="Approve Credentials"
        variant="primary"
        isLoading={isProcessing}
      />

      {/* Reject Reason Dialog */}
      <Dialog open={rejectDialogOpen} onOpenChange={(open) => !open && setRejectDialogOpen(false)}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleConfirmReject}>
            <DialogHeader>
              <div className="flex items-center gap-2 text-destructive font-bold text-base">
                <AlertTriangle className="h-5 w-5" />
                <span>Reject Contractor Application</span>
              </div>
              <DialogDescription className="text-xs text-slate-600 pt-1">
                A mandatory audit reason is required and will be surfaced directly to the contractor
                to guide corrective resubmission.
              </DialogDescription>
            </DialogHeader>

            <div className="p-4 space-y-3">
              {rejectionError && (
                <div className="p-2.5 rounded bg-rose-50 border border-destructive/20 text-xs text-destructive flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{rejectionError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Mandatory Reason for Rejection <span className="text-destructive">*</span>
                  </label>
                  <span className="text-[11px] text-slate-400 font-mono">
                    {rejectionReason.trim().length} / 500 chars (min 10)
                  </span>
                </div>
                <Textarea
                  rows={3}
                  required
                  value={rejectionReason}
                  onChange={(e) => {
                    setRejectionReason(e.target.value);
                    if (rejectionError) setRejectionError(null);
                  }}
                  placeholder="e.g. Expired municipal trade license document, invalid tax clearance copy..."
                />
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setRejectDialogOpen(false)}
                disabled={isProcessing}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                isLoading={isProcessing}
                className="font-bold"
              >
                Confirm Rejection
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
