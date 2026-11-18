import * as React from "react";
import { GrievanceStatus } from "@/types/domain";
import { STATUS_CONFIG, cn } from "@/lib/utils";

export interface StatusBadgeProps {
  status: GrievanceStatus | "overdue";
  size?: "sm" | "md";
  className?: string;
}

export function StatusBadge({ status, size = "md", className }: StatusBadgeProps) {
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.filed;
  const Icon = config.icon;

  const sizeClasses = {
    sm: "h-[22px] px-2 text-[11px] gap-1",
    md: "h-[28px] px-2.5 text-xs gap-1.5",
  };

  const iconSizes = {
    sm: "h-3.5 w-3.5",
    md: "h-4 w-4",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center font-semibold rounded-full border uppercase tracking-wider select-none shrink-0",
        config.bg,
        config.fg,
        config.border,
        sizeClasses[size],
        className
      )}
      title={config.description}
    >
      <Icon className={cn(iconSizes[size], "shrink-0")} aria-hidden="true" />
      <span>{config.label}</span>
    </span>
  );
}
