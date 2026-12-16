"use client";

import React, { useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PriorityLevel } from "@/types/domain";
import { StatusBadge } from "@/components/grievances/status-badge";
import { PriorityChip } from "@/components/grievances/priority-chip";
import { TimelineAccordion } from "@/components/grievances/timeline-accordion";
import { PhotoGrid } from "@/components/grievances/photo-grid";
import { SlaCountdown } from "@/components/sla/sla-countdown";
import { getContractorSuggestions } from "@/lib/match";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  ArrowLeft,
  MapPin,
  Calendar,
  AlertTriangle,
  HardHat,
  Award,
  CheckCircle2,
  Clock,
  Sparkles,
  User,
} from "lucide-react";
import { formatRelativeTime, cn } from "@/lib/utils";
import { triageGrievance as serverTriageGrievance, getGrievanceDetail } from "@/actions/grievances";
import { awardBid as serverAwardBid, getGrievanceBids, rejectBid as serverRejectBid } from "@/actions/bids";
import { getStaffContractors } from "@/actions/contractors";
import { useRealtime } from "@/hooks/use-realtime";

export interface StaffWorkbenchClientProps {
  grievanceId: string;
  initialGrievance: any | null;
  initialBids: any[];
  initialContractors: any[];
}

export function StaffWorkbenchClient({
  grievanceId,
  initialGrievance,
  initialBids,
  initialContractors,
}: StaffWorkbenchClientProps) {
  const router = useRouter();
  const [liveGrievance, setLiveGrievance] = useState<any | null>(initialGrievance);
  const [liveBids, setLiveBids] = useState<any[]>(initialBids);
  const [liveContractors, setLiveContractors] = useState<any[]>(initialContractors);

  // Triage form state
  const [selectedPriority, setSelectedPriority] = useState<PriorityLevel>(
    initialGrievance?.priority || "high"
  );
  const [triageNotes, setTriageNotes] = useState("");
  const [isTriaging, setIsTriaging] = useState(false);

  // Award confirmation dialog state
  const [awardConfirmOpen, setAwardConfirmOpen] = useState(false);
  const [selectedBidIdToAward, setSelectedBidIdToAward] = useState<string | null>(null);
  const [isAwarding, setIsAwarding] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [detailRes, bidsRes, contractorsRes] = await Promise.all([
        getGrievanceDetail(grievanceId),
        getGrievanceBids(grievanceId),
        getStaffContractors(),
      ]);

      if (detailRes) {
        setLiveGrievance(detailRes);
        setSelectedPriority(detailRes.priority || "high");
      }
      if (bidsRes.ok && bidsRes.data) {
        setLiveBids(bidsRes.data);
      }
      if (contractorsRes.ok && contractorsRes.data) {
        setLiveContractors(contractorsRes.data);
      }
    } catch {
      // Handled via state
    }
  }, [grievanceId]);

  // Realtime subscription for this grievance and bids (skips when no Supabase JWT)
  useRealtime({
    table: "grievances",
    filter: `id=eq.${grievanceId}`,
    onReconcile: loadData,
  });

  useRealtime({
    table: "contractor_bids",
    filter: `grievance_id=eq.${grievanceId}`,
    onReconcile: loadData,
  });

  const grievance = liveGrievance;

  if (!grievance) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-4">
        <div className="h-14 w-14 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mx-auto">
          <AlertTriangle className="h-8 w-8 text-destructive" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">Grievance Record Not Found</h1>
        <p className="text-sm text-slate-600">
          The requested ticket does not exist or has been archived.
        </p>
        <Link href="/dashboard/staff/queue">
          <Button variant="outline" className="gap-2">
            <ArrowLeft className="h-4 w-4" />
            <span>Return to Triage Queue</span>
          </Button>
        </Link>
      </div>
    );
  }

  const categoryName = grievance.category_name || "Civic Defect";
  const history = liveGrievance?.history || [];

  const allBids = liveBids.map((b) => ({
    id: b.id,
    grievance_id: b.grievance_id,
    contractor_id: b.contractor_id,
    contractor_business_name:
      b.contractor_profiles?.business_name || b.contractor_business_name || "Contractor",
    contractor_license:
      b.contractor_profiles?.license_number || b.contractor_license || "",
    bid_notes: b.bid_notes,
    status: b.status,
    created_at: b.created_at,
    updated_at: b.updated_at || b.created_at,
  }));

  const suggestions = getContractorSuggestions(
    grievance,
    liveContractors,
    allBids as any,
    liveGrievance ? [liveGrievance] : []
  );

  const handleTriageSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsTriaging(true);

    try {
      const res = await serverTriageGrievance({
        id: grievance.id,
        priority: selectedPriority,
        notes: triageNotes,
      });
      if (res.ok) {
        await loadData();
        router.refresh();
      }
    } catch {
      // Handled via state
    } finally {
      setIsTriaging(false);
    }
  };

  const handleInitiateAward = (bidId: string) => {
    setSelectedBidIdToAward(bidId);
    setAwardConfirmOpen(true);
  };

  const handleConfirmAward = async () => {
    if (!selectedBidIdToAward) return;
    setIsAwarding(true);

    try {
      const res = await serverAwardBid({ bidId: selectedBidIdToAward });
      if (res.ok) {
        await loadData();
        router.refresh();
      }
    } catch {
      // Handled via state
    } finally {
      setIsAwarding(false);
      setAwardConfirmOpen(false);
      setSelectedBidIdToAward(null);
    }
  };

  const handleRejectBid = async (bidId: string) => {
    try {
      const res = await serverRejectBid({ bidId });
      if (res.ok) {
        await loadData();
        router.refresh();
      }
    } catch {
      // Handled via state
    }
  };

  const winningBid = allBids.find((b) => b.id === selectedBidIdToAward);

  return (
    <div className="space-y-6 min-w-0">
      {/* Top back navigation */}
      <div>
        <Link
          href="/dashboard/staff/queue"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors p-1 -ml-1 rounded"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Triage Queue</span>
        </Link>
      </div>

      {/* Main 2-Column Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (7 cols on desktop) */}
        <div className="lg:col-span-7 space-y-6 min-w-0">
          <Card className="border-slate-200 shadow-elevation-1 overflow-hidden">
            {/* Header */}
            <div className="p-6 bg-slate-50/70 border-b border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold bg-white px-2.5 py-1 rounded border border-slate-200 text-slate-700">
                    #{grievance.id}
                  </span>
                  <StatusBadge status={grievance.status} size="md" />
                  <PriorityChip priority={grievance.priority} />
                </div>
                <SlaCountdown createdAt={grievance.created_at} priority={grievance.priority} />
              </div>

              <div className="min-w-0">
                <h1 className="text-2xl font-bold text-slate-900 tracking-tight break-words">
                  {categoryName}
                </h1>
                <div className="flex items-center gap-3 text-xs text-slate-600 mt-1 flex-wrap">
                  <span className="flex items-center gap-1 font-semibold text-slate-800">
                    <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
                    <span>{grievance.zone}</span>
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>Filed {formatRelativeTime(grievance.created_at)}</span>
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="flex items-center gap-1">
                    <User className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>Citizen: {grievance.citizen_name || "Citizen"}</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Description & Evidence */}
            <CardContent className="p-6 space-y-6">
              <div className="space-y-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Citizen Report Details
                </h2>
                <p className="text-sm text-slate-800 bg-slate-50/50 p-4 rounded-md border border-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                  {grievance.description}
                </p>
              </div>

              <PhotoGrid
                photos={liveGrievance?.signed_photos || grievance.photos_url}
                beforePhotos={liveGrievance?.signed_before_photos || grievance.before_photos_url}
                afterPhotos={liveGrievance?.signed_after_photos || grievance.after_photos_url}
              />

              <div className="pt-4 border-t border-slate-200 space-y-3">
                <h2 className="text-base font-bold text-slate-900 tracking-tight">
                  Status History &amp; Audit Record
                </h2>
                <TimelineAccordion
                  currentStatus={grievance.status}
                  history={history}
                  beforePhotos={liveGrievance?.signed_before_photos || grievance.before_photos_url}
                  afterPhotos={liveGrievance?.signed_after_photos || grievance.after_photos_url}
                />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column (5 cols on desktop) */}
        <div className="lg:col-span-5 space-y-6 min-w-0">
          {grievance.status === "filed" && (
            <Card className="border-amber-300 bg-amber-50/30 shadow-elevation-1">
              <CardHeader className="pb-3 border-b border-amber-200">
                <CardTitle className="text-base font-bold text-amber-900 flex items-center gap-2">
                  <Clock className="h-5 w-5 text-amber-700 shrink-0" />
                  <span>Action Required: Triage Ticket</span>
                </CardTitle>
                <p className="text-xs text-amber-800">
                  Assess severity, assign resolution priority, and open for contractor bidding.
                </p>
              </CardHeader>

              <form onSubmit={handleTriageSubmit}>
                <CardContent className="p-5 space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-700 block">
                      Assign SLA Priority <span className="text-destructive">*</span>
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(["critical", "high", "medium", "low"] as PriorityLevel[]).map((p) => {
                        const isSelected = selectedPriority === p;
                        const duration =
                          p === "critical"
                            ? "12h"
                            : p === "high"
                            ? "24h"
                            : p === "medium"
                            ? "48h"
                            : "72h";
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setSelectedPriority(p)}
                            className={cn(
                              "p-2.5 rounded-md border text-left flex flex-col justify-between transition-all min-h-[44px]",
                              isSelected
                                ? "bg-white border-primary ring-2 ring-primary/20 shadow-sm"
                                : "bg-slate-50 border-slate-200 hover:bg-white"
                            )}
                          >
                            <span className="font-bold text-xs uppercase text-slate-900">{p}</span>
                            <span className="text-[11px] text-slate-500 font-mono mt-0.5">
                              {duration} resolution target
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-700 block">
                      Triage Notes (Optional)
                    </label>
                    <Textarea
                      rows={2}
                      value={triageNotes}
                      onChange={(e) => setTriageNotes(e.target.value)}
                      placeholder="Add notes for contractor dispatch context..."
                      className="text-xs"
                    />
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    className="w-full font-bold shadow-sm"
                    isLoading={isTriaging}
                  >
                    Mark Triaged &amp; Open Bidding
                  </Button>
                </CardContent>
              </form>
            </Card>
          )}

          {/* Contractor Auto-Suggestion Panel */}
          {grievance.status !== "filed" && (
            <Card className="border-slate-200 shadow-elevation-1">
              <CardHeader className="pb-3 border-b border-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-primary shrink-0" />
                    <span>Top-5 Suggested Contractors</span>
                  </CardTitle>
                  <span className="text-[11px] font-semibold text-slate-500">
                    Trade + Zone Match
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Ranked by fewest active work orders, then earliest approval date.
                </p>
              </CardHeader>

              <CardContent className="p-4 space-y-3">
                {suggestions.length === 0 ? (
                  <div className="p-4 rounded-md bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-600">
                    <p className="font-semibold text-slate-800">
                      No approved contractors match this trade and zone.
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Broadcast will remain visible to all eligible contractors across adjacent
                      zones.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {suggestions.map((item) => (
                      <div
                        key={item.profile.id}
                        className="p-3 rounded-md border border-slate-200 bg-white hover:border-slate-300 transition-colors text-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 text-sm break-words">
                            {item.profile.business_name}
                          </span>
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 shrink-0">
                            Rank #{item.matchScoreRank}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500 text-[11px]">
                          <span className="break-all">
                            License: {item.profile.license_number}
                          </span>
                          <span className="font-semibold text-slate-700">
                            Active jobs: {item.activeWorkOrdersCount}
                          </span>
                        </div>

                        {item.hasAlreadyBid && (
                          <div className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            <span>Has submitted an active bid below</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Competitive Contractor Bids Panel */}
          <Card className="border-slate-200 shadow-elevation-1">
            <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <HardHat className="h-4 w-4 text-primary shrink-0" />
                  <span>Contractor Bids ({allBids.length})</span>
                </CardTitle>
                <p className="text-xs text-slate-500">
                  Review proposals and award the work order.
                </p>
              </div>
            </CardHeader>

            <CardContent className="p-4 space-y-3">
              {allBids.length === 0 ? (
                <div className="p-6 rounded-md bg-slate-50 border border-dashed border-slate-200 text-center space-y-1">
                  <HardHat className="h-8 w-8 text-slate-300 mx-auto" />
                  <p className="text-xs font-semibold text-slate-700">
                    No contractor bids submitted yet
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Contractors with approved trade credentials in this zone can inspect this
                    grievance and submit bids.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {allBids.map((bid) => {
                    const isAwarded = bid.status === "awarded";
                    const isRejected = bid.status === "rejected";

                    return (
                      <div
                        key={bid.id}
                        className={cn(
                          "p-4 rounded-lg border text-xs space-y-3 transition-all",
                          isAwarded
                            ? "border-emerald-300 bg-emerald-50/40"
                            : isRejected
                            ? "border-rose-200 bg-slate-50 opacity-60"
                            : "border-slate-200 bg-white shadow-2xs"
                        )}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-bold text-sm text-slate-900 block break-words">
                              {bid.contractor_business_name}
                            </span>
                            <span className="text-[11px] text-slate-500 block break-words">
                              License: {bid.contractor_license} · Submitted{" "}
                              {formatRelativeTime(bid.created_at)}
                            </span>
                          </div>

                          <span
                            className={cn(
                              "px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider border shrink-0",
                              isAwarded
                                ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                                : isRejected
                                ? "bg-rose-100 text-rose-800 border-rose-300"
                                : "bg-slate-100 text-slate-700 border-slate-200"
                            )}
                          >
                            {bid.status}
                          </span>
                        </div>

                        <div className="p-3 rounded bg-white border border-slate-200 text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                          {bid.bid_notes}
                        </div>

                        {grievance.status === "triaged" && bid.status === "submitted" && (
                          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleRejectBid(bid.id)}
                              className="text-xs text-rose-700 hover:text-rose-800 hover:bg-rose-50"
                            >
                              Reject Bid
                            </Button>
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              onClick={() => handleInitiateAward(bid.id)}
                              className="text-xs font-bold gap-1 shadow-sm"
                            >
                              <Award className="h-3.5 w-3.5" />
                              <span>Award Work Order</span>
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Atomic Bid Award Confirmation Dialog */}
      <ConfirmDialog
        isOpen={awardConfirmOpen}
        onClose={() => setAwardConfirmOpen(false)}
        onConfirm={handleConfirmAward}
        title="Confirm Contractor Bid Award"
        description={`Are you sure you want to award this municipal work order to ${
          winningBid?.contractor_business_name || "this contractor"
        }? This atomic action will assign the grievance, issue the official work order, and reject all other competing bids.`}
        confirmLabel="Award Work Order"
        variant="primary"
        isLoading={isAwarding}
      />
    </div>
  );
}
