"use client";

import React, { use, useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { getGrievanceDetail } from "@/actions/grievances";
import { useRealtime } from "@/hooks/use-realtime";
import { StatusBadge } from "@/components/grievances/status-badge";
import { PriorityChip } from "@/components/grievances/priority-chip";
import { TimelineAccordion } from "@/components/grievances/timeline-accordion";
import { PhotoGrid } from "@/components/grievances/photo-grid";
import { PhotoLightbox } from "@/components/grievances/photo-lightbox";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SkeletonCard } from "@/components/shared/skeleton";
import { formatAbsoluteDateTime, formatRelativeTime } from "@/lib/utils";
import {
  ArrowLeft,
  MapPin,
  Calendar,
  Building2,
  HardHat,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

export default function CitizenGrievanceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const grievanceId = resolvedParams.id;

  const [liveGrievance, setLiveGrievance] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  const fetchDetail = useCallback(async () => {
    try {
      const data = await getGrievanceDetail(grievanceId);
      if (data) {
        setLiveGrievance(data);
      }
    } catch {
      // Handle network error
    } finally {
      setIsLoading(false);
    }
  }, [grievanceId]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  useRealtime(
    `grievance:${grievanceId}`,
    [
      { table: "grievances", event: "*", filter: `id=eq.${grievanceId}` },
      { table: "status_history", event: "*", filter: `grievance_id=eq.${grievanceId}` },
    ],
    () => { fetchDetail(); },
    undefined,
    () => { fetchDetail(); }
  );

  const grievance = liveGrievance;

  // Authorization: RLS ensures citizens only retrieve their own grievances
  const isAuthorized = !!grievance;

  if (isLoading && !grievance) {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <SkeletonCard />
      </div>
    );
  }

  if (!grievance || !isAuthorized) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-4">
        <div className="h-14 w-14 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mx-auto">
          <AlertCircle className="h-8 w-8 text-destructive" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">Grievance Not Found</h1>
        <p className="text-sm text-slate-600">
          The requested grievance record was not found or you do not have permission to access it.
        </p>
        <div className="pt-2">
          <Link href="/dashboard/citizen/grievances">
            <Button variant="outline" className="gap-2">
              <ArrowLeft className="h-4 w-4" />
              <span>Back to My Grievances</span>
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const categoryName = grievance.category_name || "Civic Complaint";

  // Relevant status history for this grievance
  const history = liveGrievance?.history || [];

  // Use signed photos if available, otherwise raw paths / data URLs
  const displayPhotos = liveGrievance?.signed_photos?.length
    ? liveGrievance.signed_photos
    : grievance.photos_url || [];

  const beforePhotos = liveGrievance?.signed_before_photos || [];
  const afterPhotos = liveGrievance?.signed_after_photos || [];

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Top back navigation */}
      <div>
        <Link
          href="/dashboard/citizen/grievances"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors p-1 -ml-1 rounded"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to My Grievances</span>
        </Link>
      </div>

      {/* Main Ticket Card */}
      <Card className="border-slate-200 shadow-elevation-1 overflow-hidden">
        {/* Ticket Header */}
        <div className="p-6 bg-slate-50/70 border-b border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-xs font-mono font-bold bg-white px-2.5 py-1 rounded border border-slate-200 text-slate-600 shadow-2xs">
                #{grievance.id}
              </span>
              <StatusBadge status={grievance.status} size="md" />
              <PriorityChip priority={grievance.priority} />
            </div>

            <div className="text-xs text-slate-500 font-medium">
              Reported on {formatAbsoluteDateTime(grievance.created_at)}
            </div>
          </div>

          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {categoryName}
            </h1>
            <div className="flex items-center gap-4 text-xs text-slate-600 mt-1 flex-wrap">
              <span className="flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-primary" />
                <strong className="text-slate-800">{grievance.zone}</strong>
              </span>
              <span>·</span>
              <span>Last updated {formatRelativeTime(grievance.updated_at || grievance.created_at)}</span>
            </div>
          </div>
        </div>

        {/* Ticket Content Body */}
        <div className="p-6 space-y-6">
          {/* Assigned Contractor Banner (PRD F-2, architecture.md §3) */}
          {grievance.assigned_contractor_name && (
            <div className="p-4 rounded-lg bg-teal-50/80 border border-teal-200 flex items-start gap-3">
              <div className="p-2 rounded-md bg-teal-600 text-white shrink-0 mt-0.5">
                <HardHat className="h-4 w-4" />
              </div>
              <div className="text-xs space-y-0.5">
                <div className="font-bold text-teal-950 text-sm">
                  Assigned Contractor: {grievance.assigned_contractor_name}
                </div>
                <p className="text-teal-800">
                  Municipal operations dispatched this contractor to inspect and repair the reported defect.
                </p>
              </div>
            </div>
          )}

          {/* Description Section */}
          <div className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Citizen Problem Description
            </h2>
            <div className="p-4 rounded-md bg-slate-50 border border-slate-200 text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
              {grievance.description}
            </div>
          </div>

          {/* Photographic Evidence Grid */}
          <div className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Submitted Photographic Evidence ({displayPhotos.length})
            </h2>
            <PhotoGrid
              photos={displayPhotos}
            />
          </div>

          {/* 5-State Lifecycle Progression Timeline (PRD §1.2, screen-specs.md §3.4) */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 tracking-tight">
                Lifecycle Progression & Resolution Audit Trail
              </h2>
              <span className="text-xs text-slate-500 font-medium">
                {history.length} logged events
              </span>
            </div>

            <div className="pt-2">
              <TimelineAccordion
                currentStatus={grievance.status}
                history={history}
                beforePhotos={beforePhotos}
                afterPhotos={afterPhotos}
                onPhotoClick={(url) => setLightboxImage(url)}
              />
            </div>
          </div>
        </div>
      </Card>

      {/* Fullscreen Photo Lightbox */}
      <PhotoLightbox
        isOpen={Boolean(lightboxImage)}
        onClose={() => setLightboxImage(null)}
        images={displayPhotos.map((url: string, idx: number) => ({
          url,
          label: `Evidence Photo #${idx + 1}`,
        }))}
        initialIndex={displayPhotos.indexOf(lightboxImage || "")}
      />
    </div>
  );
}
