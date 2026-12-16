"use client";

import React, { useState, useCallback, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { submitBid as serverSubmitBid, getContractorBids } from "@/actions/bids";
import { getGrievanceDetail } from "@/actions/grievances";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/grievances/status-badge";
import { PriorityChip } from "@/components/grievances/priority-chip";
import { SlaCountdown } from "@/components/sla/sla-countdown";
import { PhotoGrid } from "@/components/grievances/photo-grid";
import {
  ArrowLeft,
  MapPin,
  Send,
  CheckCircle2,
  AlertCircle,
  HardHat,
} from "lucide-react";
import { formatAbsoluteDateTime, formatRelativeTime } from "@/lib/utils";
import { useRealtime } from "@/hooks/use-realtime";

interface ContractorOpportunityDetailClientProps {
  grievanceId: string;
  initialGrievance: any | null;
  initialExistingBid: any | null;
}

export function ContractorOpportunityDetailClient({
  grievanceId,
  initialGrievance,
  initialExistingBid,
}: ContractorOpportunityDetailClientProps) {
  const router = useRouter();
  const [liveGrievance, setLiveGrievance] = useState<any>(initialGrievance);
  const [existingBid, setExistingBid] = useState<any>(initialExistingBid);

  const [bidNotes, setBidNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setLiveGrievance(initialGrievance);
  }, [initialGrievance]);

  useEffect(() => {
    setExistingBid(initialExistingBid);
  }, [initialExistingBid]);

  const loadData = useCallback(async () => {
    try {
      const [detailRes, bidsRes] = await Promise.all([
        getGrievanceDetail(grievanceId),
        getContractorBids(),
      ]);

      if (detailRes) {
        setLiveGrievance(detailRes);
      }
      if (bidsRes.ok && bidsRes.data) {
        const found = bidsRes.data.find(
          (b: any) => b.grievance_id === grievanceId || b.grievanceId === grievanceId
        );
        if (found) {
          setExistingBid(found);
        }
      }
    } catch {
      // Ignore transient errors during background reconciliation
    }
  }, [grievanceId]);

  useRealtime({
    table: "contractor_bids",
    filter: `grievance_id=eq.${grievanceId}`,
    onReconcile: loadData,
  });

  const grievance = liveGrievance;
  const activeExistingBid = existingBid;

  if (!grievance) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Opportunity Not Found</h1>
        <p className="text-sm text-slate-600">
          The requested work order opportunity does not exist or has been closed.
        </p>
        <Link href="/dashboard/contractor/opportunities">
          <Button variant="outline">Back to Opportunities Feed</Button>
        </Link>
      </div>
    );
  }

  const categoryName = grievance.category_name || "Civic Defect";
  const photos = grievance.signed_photos?.length
    ? grievance.signed_photos
    : grievance.photos_url || [];
  const beforePhotos = grievance.signed_before_photos?.length
    ? grievance.signed_before_photos
    : grievance.before_photos_url || [];
  const afterPhotos = grievance.signed_after_photos?.length
    ? grievance.signed_after_photos
    : grievance.after_photos_url || [];

  const handleSubmitBid = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (bidNotes.trim().length < 10) {
      setError("Please provide detailed bid notes (at least 10 characters).");
      return;
    }
    if (bidNotes.trim().length > 1000) {
      setError("Bid notes cannot exceed 1000 characters.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await serverSubmitBid({
        grievanceId: grievance.id,
        bidNotes: bidNotes.trim(),
      });

      if (res.ok) {
        await loadData();
        router.push("/dashboard/contractor/bids");
      } else {
        const errorMsg =
          typeof res.error === "string" ? res.error : res.error?.message || "Failed to submit bid.";
        setError(errorMsg);
      }
    } catch (err: any) {
      setError(err.message || "Failed to submit bid.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 min-w-0">
      {/* Back button */}
      <div>
        <Link
          href="/dashboard/contractor/opportunities"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors p-1 -ml-1 rounded"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Opportunities</span>
        </Link>
      </div>

      {/* Main Ticket Inspection */}
      <Card className="border-slate-200 shadow-elevation-1 overflow-hidden">
        <div className="p-5 sm:p-6 bg-slate-50/70 border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <span className="font-mono text-xs font-bold bg-white px-2.5 py-1 rounded border border-slate-200 text-slate-700 break-all">
                #{grievance.id}
              </span>
              <StatusBadge status={grievance.status} size="md" />
              <PriorityChip priority={grievance.priority} />
            </div>
            <SlaCountdown createdAt={grievance.created_at} priority={grievance.priority} />
          </div>

          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              {categoryName}
            </h1>
            <div className="flex items-center gap-x-3 gap-y-1 text-xs text-slate-600 mt-1 flex-wrap">
              <span className="flex items-center gap-1 font-semibold text-slate-800">
                <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
                <span>{grievance.zone}</span>
              </span>
              <span>·</span>
              <span>Filed {formatRelativeTime(grievance.created_at)}</span>
              <span>·</span>
              <span>Deadline: {formatAbsoluteDateTime(grievance.created_at)}</span>
            </div>
          </div>
        </div>

        <CardContent className="p-5 sm:p-6 space-y-6">
          <div className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Grievance Scope & Description
            </h2>
            <p className="text-sm text-slate-800 bg-white p-4 rounded-md border border-slate-200 leading-relaxed whitespace-pre-wrap break-words">
              {grievance.description}
            </p>
          </div>

          {/* Citizen Photographic Evidence */}
          <PhotoGrid photos={photos} beforePhotos={beforePhotos} afterPhotos={afterPhotos} />

          {/* Bid Submission or Status Section */}
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
                <HardHat className="h-5 w-5 text-primary shrink-0" />
                <span>Competitive Contractor Bid</span>
              </h2>
              <span className="text-[11px] text-slate-500">Scope & Methodology Proposal</span>
            </div>

            {activeExistingBid ? (
              <div className="p-5 rounded-lg border border-emerald-200 bg-emerald-50/40 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                    <span>Bid Submitted on {formatAbsoluteDateTime(activeExistingBid.created_at)}</span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-300">
                    Status: {activeExistingBid.status}
                  </span>
                </div>
                <div className="p-3 bg-white rounded border border-slate-200 text-xs text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                  {activeExistingBid.bid_notes}
                </div>
                <p className="text-xs text-slate-500 italic">
                  Municipal officers will review your proposal and make an atomic award determination.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmitBid} className="space-y-4">
                {error && (
                  <div className="p-3 rounded-md bg-rose-50 border border-destructive/20 text-xs text-destructive flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-sm font-semibold text-slate-800">
                      Scope of Work, Mobilization Approach & Timeline Notes{" "}
                      <span className="text-destructive">*</span>
                    </label>
                    <span className="text-xs text-slate-500 font-mono">
                      {bidNotes.trim().length} / 1000 chars (min 10)
                    </span>
                  </div>
                  <Textarea
                    rows={4}
                    required
                    value={bidNotes}
                    onChange={(e) => setBidNotes(e.target.value)}
                    placeholder="Specify available machinery, crew deployment time, and execution methodology..."
                  />
                  <p className="text-[11px] text-slate-500">
                    * Per municipal rules, bids carry operational notes only; financial settlements occur off-platform.
                  </p>
                </div>

                <div className="flex justify-end pt-2">
                  <Button
                    type="submit"
                    size="lg"
                    className="font-bold gap-2 shadow-sm w-full sm:w-auto"
                    isLoading={isSubmitting}
                  >
                    <Send className="h-4 w-4" />
                    <span>Submit Competitive Bid</span>
                  </Button>
                </div>
              </form>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
