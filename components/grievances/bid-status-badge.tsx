import * as React from "react";
import { BidStatus, ProfileStatus } from "@/types/domain";
import { BID_STATUS_CONFIG, VERIFICATION_STATUS_CONFIG, cn } from "@/lib/utils";

export function BidStatusBadge({
  status,
  className,
}: {
  status: BidStatus;
  className?: string;
}) {
  const config = BID_STATUS_CONFIG[status] || BID_STATUS_CONFIG.submitted;
  const Icon = config.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-semibold select-none",
        config.badgeClass,
        className
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{config.label}</span>
    </span>
  );
}

export function VerificationBadge({
  status,
  className,
}: {
  status: ProfileStatus;
  className?: string;
}) {
  const config = VERIFICATION_STATUS_CONFIG[status] || VERIFICATION_STATUS_CONFIG.pending;
  const Icon = config.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold select-none",
        config.badgeClass,
        className
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{config.label}</span>
    </span>
  );
}
