"use client";

import React, { useState, useEffect } from "react";
import { Clock, AlarmClock } from "lucide-react";
import { PriorityLevel } from "@/types/domain";
import { calculateSlaInfo, SlaInfo } from "@/lib/sla";
import { formatAbsoluteDateTime, cn } from "@/lib/utils";

export interface SlaCountdownProps {
  createdAt: string;
  priority: PriorityLevel | null;
  className?: string;
  showBadge?: boolean;
}

export function SlaCountdown({
  createdAt,
  priority,
  className,
  showBadge = false,
}: SlaCountdownProps) {
  const [sla, setSla] = useState<SlaInfo>(() =>
    calculateSlaInfo(createdAt, priority)
  );

  useEffect(() => {
    // Tick every 1 second
    const interval = setInterval(() => {
      setSla(calculateSlaInfo(createdAt, priority));
    }, 1000);
    return () => clearInterval(interval);
  }, [createdAt, priority]);

  const deadlineFormatted = formatAbsoluteDateTime(sla.deadline.toISOString());

  if (sla.isOverdue) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold uppercase tracking-wider bg-rose-100 text-rose-800 border border-rose-300 font-mono tabular-nums select-none",
          className
        )}
        title={`SLA Deadline passed on ${deadlineFormatted}`}
      >
        <AlarmClock className="h-3.5 w-3.5 text-rose-700 shrink-0" aria-hidden="true" />
        <span aria-hidden="true">OVERDUE {sla.formattedCountdown}</span>
        <span className="sr-only">Overdue by {sla.formattedCountdown}. Deadline was {deadlineFormatted}</span>
      </span>
    );
  }

  const urgencyStyles = {
    normal: "text-slate-600 bg-slate-50 border-slate-200",
    warning: "text-amber-800 bg-amber-50 border-amber-300 font-semibold",
    critical: "text-rose-800 bg-rose-50 border-rose-300 font-bold",
    overdue: "text-rose-800 bg-rose-100 border-rose-300 font-bold",
  };

  const Icon = sla.urgencyBand === "critical" ? AlarmClock : Clock;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-mono tabular-nums select-none",
        urgencyStyles[sla.urgencyBand],
        className
      )}
      title={`SLA Deadline: ${deadlineFormatted} (${sla.totalDurationHours}h window)`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span aria-hidden="true">{sla.formattedCountdown} left</span>
      <span className="sr-only">
        SLA time remaining: {sla.formattedCountdown}. Due by {deadlineFormatted}
      </span>
    </span>
  );
}
