"use client";

import React, { useState, useCallback, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/grievances/status-badge";
import { PriorityChip } from "@/components/grievances/priority-chip";
import { SlaCountdown } from "@/components/sla/sla-countdown";
import { PhotoGrid } from "@/components/grievances/photo-grid";
import { ImageDropzone } from "@/components/forms/image-dropzone";
import {
  ArrowLeft,
  MapPin,
  Play,
  CheckCircle2,
  AlertCircle,
  HardHat,
  Send,
} from "lucide-react";
import { formatAbsoluteDateTime, formatRelativeTime } from "@/lib/utils";
import {
  startWork as serverStartWork,
  submitFixConfirmation as serverSubmitFix,
} from "@/actions/contractors";
import { getGrievanceDetail } from "@/actions/grievances";
import { useRealtime } from "@/hooks/use-realtime";

interface ContractorWorkOrderDetailClientProps {
  grievanceId: string;
  initialGrievance: any | null;
}

export function ContractorWorkOrderDetailClient({
  grievanceId,
  initialGrievance,
}: ContractorWorkOrderDetailClientProps) {
  const router = useRouter();
  const [liveGrievance, setLiveGrievance] = useState<any>(initialGrievance);

  const [beforePhotos, setBeforePhotos] = useState<string[]>([]);
  const [afterPhotos, setAfterPhotos] = useState<string[]>([]);
  const [closingNotes, setClosingNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isStartingWork, setIsStartingWork] = useState(false);
  const [isSubmittingFix, setIsSubmittingFix] = useState(false);

  useEffect(() => {
    setLiveGrievance(initialGrievance);
  }, [initialGrievance]);

  const loadData = useCallback(async () => {
    try {
      const res = await getGrievanceDetail(grievanceId);
      if (res) {
        setLiveGrievance(res);
      }
    } catch {
      // Ignore transient errors during background reconciliation
    }
  }, [grievanceId]);

  useRealtime({
    table: "grievances",
    filter: `id=eq.${grievanceId}`,
    onReconcile: loadData,
  });

  const grievance = liveGrievance;

  if (!grievance) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Work Order Not Found</h1>
        <p className="text-sm text-slate-600">
          The requested work order does not exist or has been removed.
        </p>
        <Link href="/dashboard/contractor/work-orders">
          <Button variant="outline">Back to Work Orders</Button>
        </Link>
      </div>
    );
  }

  const categoryName = grievance.category_name || "Civic Defect";
  const photos = grievance.signed_photos?.length
    ? grievance.signed_photos
    : grievance.photos_url || [];
  const existingBeforePhotos = grievance.signed_before_photos?.length
    ? grievance.signed_before_photos
    : grievance.before_photos_url || [];
  const existingAfterPhotos = grievance.signed_after_photos?.length
    ? grievance.signed_after_photos
    : grievance.after_photos_url || [];

  const handleStartWork = async () => {
    setIsStartingWork(true);
    setErrors((prev) => ({ ...prev, form: "" }));
    try {
      const res = await serverStartWork({ grievanceId: grievance.id });
      if (res.ok) {
        await loadData();
        router.refresh();
      } else {
        const errorMsg =
          typeof res.error === "string"
            ? res.error
            : res.error?.message || "Failed to start work.";
        setErrors((prev) => ({ ...prev, form: errorMsg }));
      }
    } catch (err: any) {
      setErrors((prev) => ({ ...prev, form: err.message || "Failed to start work." }));
    } finally {
      setIsStartingWork(false);
    }
  };

  const validateFix = () => {
    const errs: Record<string, string> = {};

    if (beforePhotos.length < 1) {
      errs.beforePhotos = "At least 1 Before photo is required.";
    }
    if (afterPhotos.length < 1) {
      errs.afterPhotos = "At least 1 After photo showing the completed fix is required.";
    }
    if (!closingNotes.trim()) {
      errs.closingNotes = "Closing audit notes are required.";
    } else if (closingNotes.trim().length < 20) {
      errs.closingNotes = `Closing notes must be at least 20 characters (currently ${closingNotes.trim().length}).`;
    } else if (closingNotes.trim().length > 1000) {
      errs.closingNotes = "Closing notes cannot exceed 1000 characters.";
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleFixSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateFix()) return;

    setIsSubmittingFix(true);
    setErrors((prev) => ({ ...prev, form: "" }));
    try {
      const res = await serverSubmitFix({
        grievanceId: grievance.id,
        beforePhotos: beforePhotos.map((p, i) =>
          p.startsWith("data:") ? `fixes/${grievance.id}/before/b_${i + 1}.jpg` : p
        ),
        afterPhotos: afterPhotos.map((p, i) =>
          p.startsWith("data:") ? `fixes/${grievance.id}/after/a_${i + 1}.jpg` : p
        ),
        closingNotes: closingNotes.trim(),
      });

      if (res.ok) {
        await loadData();
        router.refresh();
      } else {
        const errorMsg =
          typeof res.error === "string"
            ? res.error
            : res.error?.message || "Failed to submit fix.";
        setErrors((prev) => ({ ...prev, form: errorMsg }));
      }
    } catch (err: any) {
      setErrors((prev) => ({ ...prev, form: err.message || "Failed to submit fix." }));
    } finally {
      setIsSubmittingFix(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 min-w-0">
      {/* Back button */}
      <div>
        <Link
          href="/dashboard/contractor/work-orders"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors p-1 -ml-1 rounded"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Work Orders</span>
        </Link>
      </div>

      {/* Main Card */}
      <Card className="border-slate-200 shadow-elevation-1 overflow-hidden">
        {/* Header */}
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
              <span>Assigned {formatRelativeTime(grievance.updated_at || grievance.created_at)}</span>
              <span>·</span>
              <span>Deadline: {formatAbsoluteDateTime(grievance.created_at)}</span>
            </div>
          </div>
        </div>

        <CardContent className="p-5 sm:p-6 space-y-6">
          {/* Grievance Description */}
          <div className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Work Order Specifications & Defect Location
            </h2>
            <p className="text-sm text-slate-800 bg-slate-50 p-4 rounded-md border border-slate-200 leading-relaxed whitespace-pre-wrap break-words">
              {grievance.description}
            </p>
          </div>

          {/* Photographic Evidence */}
          <PhotoGrid
            photos={photos}
            beforePhotos={existingBeforePhotos}
            afterPhotos={existingAfterPhotos}
          />

          {/* STAGE 1: Assigned -> Start Work */}
          {grievance.status === "assigned" && (
            <div className="p-6 rounded-lg bg-teal-50/70 border border-teal-200 space-y-4">
              <div className="flex items-start gap-3">
                <HardHat className="h-6 w-6 text-primary shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-bold text-slate-900 text-base">
                    Work Order Ready for Mobilization
                  </h3>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Click <strong>Start Work</strong> when your repair crew and equipment arrive on site. This updates the citizen tracking timeline in real time.
                  </p>
                </div>
              </div>

              {errors.form && (
                <div className="p-3 rounded-md bg-rose-50 border border-destructive/20 text-xs text-destructive flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{errors.form}</span>
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <Button
                  size="lg"
                  className="font-bold gap-2 shadow-sm w-full sm:w-auto"
                  onClick={handleStartWork}
                  isLoading={isStartingWork}
                >
                  <Play className="h-4 w-4" />
                  <span>Start Work (Mobilize On Site)</span>
                </Button>
              </div>
            </div>
          )}

          {/* STAGE 2: In Progress -> Fix Confirmation Form */}
          {grievance.status === "in_progress" && (
            <form onSubmit={handleFixSubmit} className="space-y-6 pt-4 border-t border-slate-200">
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                  <span>Submit Fix Confirmation & Photographic Proof</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Resolution requires before-and-after photographic evidence and audit closing notes per municipal quality standards.
                </p>
              </div>

              {errors.form && (
                <div className="p-3 rounded-md bg-rose-50 border border-destructive/20 text-xs text-destructive flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{errors.form}</span>
                </div>
              )}

              <ImageDropzone
                label="Before Photos (Prior to repair on site)"
                description="Upload 1 to 3 photos documenting defect state before beginning work"
                minCount={1}
                maxCount={3}
                value={beforePhotos}
                onChange={(p) => {
                  setBeforePhotos(p);
                  if (errors.beforePhotos) setErrors((prev) => ({ ...prev, beforePhotos: "" }));
                }}
                error={errors.beforePhotos}
              />

              <ImageDropzone
                label="After Photos (Completed repair proof)"
                description="Upload 1 to 3 photos documenting completed repair and cleared work zone"
                minCount={1}
                maxCount={3}
                value={afterPhotos}
                onChange={(p) => {
                  setAfterPhotos(p);
                  if (errors.afterPhotos) setErrors((prev) => ({ ...prev, afterPhotos: "" }));
                }}
                error={errors.afterPhotos}
              />

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-sm font-semibold text-slate-800">
                    Closing Audit Notes <span className="text-destructive">*</span>
                  </label>
                  <span className="text-xs text-slate-500 font-mono">
                    {closingNotes.trim().length} / 1000 chars (min 20)
                  </span>
                </div>
                <Textarea
                  rows={4}
                  required
                  value={closingNotes}
                  onChange={(e) => {
                    setClosingNotes(e.target.value);
                    if (errors.closingNotes) setErrors((prev) => ({ ...prev, closingNotes: "" }));
                  }}
                  placeholder="Detail the materials used, repair steps taken, curing time, and post-work safety measures..."
                />
                {errors.closingNotes && (
                  <p className="text-xs text-destructive font-medium">{errors.closingNotes}</p>
                )}
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  type="submit"
                  size="lg"
                  className="font-bold gap-2 shadow-sm bg-emerald-700 hover:bg-emerald-800 w-full sm:w-auto"
                  isLoading={isSubmittingFix}
                >
                  <Send className="h-4 w-4" />
                  <span>Submit Verified Fix & Complete Work Order</span>
                </Button>
              </div>
            </form>
          )}

          {/* STAGE 3: Resolved */}
          {grievance.status === "resolved" && (
            <div className="p-6 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-3">
              <div className="flex items-center gap-2 font-bold text-base text-emerald-900">
                <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0" />
                <span>Work Order Successfully Resolved & Verified!</span>
              </div>
              <p className="text-xs text-emerald-900 leading-relaxed font-medium">
                Photographic proof has been committed to the public grievance record and the citizen has received a resolution completion notice.
              </p>
              {grievance.closing_notes && (
                <div className="p-3 bg-white rounded border border-emerald-200 text-xs text-slate-800 break-words">
                  <strong>Closing Notes:</strong> {grievance.closing_notes}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
