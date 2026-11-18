import * as React from "react";
import { PriorityLevel } from "@/types/domain";
import { PRIORITY_CONFIG, cn } from "@/lib/utils";

export interface PriorityChipProps {
  priority: PriorityLevel | null;
  className?: string;
}

export function PriorityChip({ priority, className }: PriorityChipProps) {
  if (!priority) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-dashed border-slate-300 text-xs text-slate-500 font-medium select-none",
          className
        )}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-slate-300" aria-hidden="true" />
        <span>Unassigned</span>
      </span>
    );
  }

  const config = PRIORITY_CONFIG[priority];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-semibold select-none",
        config.outlineClass,
        className
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", config.dotClass)} aria-hidden="true" />
      <span>{config.label} Priority</span>
    </span>
  );
}
