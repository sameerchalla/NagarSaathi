"use client";

import React, { useState } from "react";
import {
  GrievanceStatus,
  StatusHistory,
  UserRole,
} from "@/types/domain";
import { LIFECYCLE_ORDER, getStatusIndex } from "@/lib/state-machine";
import { STATUS_CONFIG, formatRelativeTime, formatAbsoluteDateTime, cn } from "@/lib/utils";
import { StatusBadge } from "./status-badge";
import { ChevronDown, ChevronUp, Image as ImageIcon, Check } from "lucide-react";

export interface TimelineAccordionProps {
  currentStatus: GrievanceStatus;
  history: StatusHistory[];
  beforePhotos?: string[];
  afterPhotos?: string[];
  className?: string;
  onPhotoClick?: (url: string) => void;
}

export function TimelineAccordion({
  currentStatus,
  history,
  beforePhotos = [],
  afterPhotos = [],
  className,
  onPhotoClick,
}: TimelineAccordionProps) {
  const currentIdx = getStatusIndex(currentStatus);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({
    [currentStatus]: true, // Newest/current state is expanded by default
  });

  const toggleExpand = (key: string) => {
    setExpandedIds((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const roleLabels: Record<UserRole, string> = {
    citizen: "Citizen",
    staff: "Municipal Officer",
    contractor: "Authorized Contractor",
    admin: "System Administrator",
  };

  return (
    <div className={cn("relative pl-6 sm:pl-8 space-y-6", className)}>
      {/* Continuous vertical timeline rail */}
      <div
        className="absolute left-[13px] sm:left-[17px] top-4 bottom-4 w-0.5 bg-slate-200 -z-0"
        aria-hidden="true"
      />

      {LIFECYCLE_ORDER.map((stageStatus, index) => {
        const isPastOrCurrent = index <= currentIdx;
        const isCurrent = index === currentIdx;
        const isFuture = index > currentIdx;

        // Find relevant status_history entry for this state (if reached)
        const historyEntry = history.find((h) => h.status === stageStatus);
        const stageConfig = STATUS_CONFIG[stageStatus];
        const isExpanded = !!expandedIds[stageStatus];

        if (isFuture) {
          return (
            <div key={stageStatus} className="relative flex items-start gap-3 opacity-60">
              {/* Ghost Timeline Node */}
              <div
                className="relative z-10 flex h-7 w-7 sm:h-9 sm:w-9 items-center justify-center rounded-full border-2 border-dashed border-slate-300 bg-white text-slate-400 shrink-0"
                aria-hidden="true"
              >
                <span className="text-xs font-bold">{index + 1}</span>
              </div>

              <div className="flex-1 pt-1 sm:pt-1.5 pb-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-slate-500 uppercase tracking-wide">
                    {stageConfig.label}
                  </span>
                  <span className="text-xs text-slate-400">(Pending stage)</span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">{stageConfig.description}</p>
              </div>
            </div>
          );
        }

        // Active or Past Completed Node
        return (
          <div
            key={stageStatus}
            className={cn(
              "relative flex items-start gap-3 rounded-lg transition-all",
              isCurrent && "bg-slate-50/80 p-2 sm:p-3 -ml-2 sm:-ml-3 border border-slate-200"
            )}
          >
            {/* Active/Completed Dot */}
            <div
              className={cn(
                "relative z-10 flex h-7 w-7 sm:h-9 sm:w-9 items-center justify-center rounded-full border-2 text-white shrink-0 shadow-sm transition-transform",
                stageConfig.solid,
                isCurrent ? "border-white ring-4 ring-primary/20 scale-105" : "border-white"
              )}
              aria-hidden="true"
            >
              <Check className="h-4 w-4 sm:h-5 sm:w-5 stroke-[2.5]" />
            </div>

            {/* Content card */}
            <div className="flex-1 min-w-0 pt-0.5 sm:pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <StatusBadge status={stageStatus} size={isCurrent ? "md" : "sm"} />
                  {isCurrent && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-primary text-white tracking-wide uppercase">
                      Current Stage
                    </span>
                  )}
                  {historyEntry && (
                    <span
                      className="text-xs text-slate-500 font-medium"
                      title={formatAbsoluteDateTime(historyEntry.timestamp)}
                    >
                      {formatRelativeTime(historyEntry.timestamp)}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => toggleExpand(stageStatus)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 min-h-[32px] px-2 py-1 rounded hover:bg-slate-200/60"
                  aria-expanded={isExpanded}
                >
                  <span>{isExpanded ? "Hide notes" : "View details"}</span>
                  {isExpanded ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {/* Actor attribution */}
              {historyEntry && (
                <div className="mt-1 text-xs text-slate-600">
                  Updated by{" "}
                  <strong className="text-slate-900 font-semibold">
                    {historyEntry.actor_name || "Official"}
                  </strong>{" "}
                  ({roleLabels[historyEntry.actor_role] || historyEntry.actor_role})
                </div>
              )}

              {/* Expanded details */}
              {isExpanded && historyEntry && (
                <div className="mt-2.5 p-3 rounded-md bg-white border border-slate-200 text-sm space-y-2 text-slate-700 shadow-sm">
                  {historyEntry.notes && (
                    <p className="whitespace-pre-wrap leading-relaxed text-slate-800 break-words text-xs sm:text-sm">
                      {historyEntry.notes}
                    </p>
                  )}
                  <div className="text-xs text-slate-400 pt-1 border-t border-slate-100 flex items-center justify-between">
                    <span>Logged on: {formatAbsoluteDateTime(historyEntry.timestamp)}</span>
                  </div>

                  {/* If Resolved stage has photos */}
                  {stageStatus === "resolved" && (afterPhotos.length > 0 || beforePhotos.length > 0) && (
                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      <div className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                        <ImageIcon className="h-3.5 w-3.5 text-primary" />
                        Resolution Photographic Proof
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                        {afterPhotos.map((url, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => onPhotoClick?.(url)}
                            className="group relative aspect-video rounded overflow-hidden border border-slate-200 bg-slate-100 focus:outline-none focus:ring-2 focus:ring-ring"
                          >
                            <img
                              src={url}
                              alt={`Resolution proof ${i + 1}`}
                              className="h-full w-full object-cover transition-transform group-hover:scale-105"
                            />
                            <span className="absolute bottom-1 left-1 px-1.5 py-0.5 text-[10px] font-bold bg-slate-900/80 text-white rounded">
                              After #{i + 1}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
