import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import {
  FileText,
  ClipboardCheck,
  UserCheck,
  Hammer,
  CheckCircle2,
  AlarmClock,
  Clock,
  XCircle,
  AlertTriangle,
} from "lucide-react";
import type {
  GrievanceStatus,
  PriorityLevel,
  BidStatus,
  ProfileStatus,
} from "@/types/domain";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Canonical Status Configurations (design-system.md §2.2)
export const STATUS_CONFIG: Record<
  GrievanceStatus | "overdue",
  {
    label: string;
    icon: typeof FileText;
    bg: string;
    fg: string;
    border: string;
    solid: string;
    description: string;
  }
> = {
  filed: {
    label: "FILED",
    icon: FileText,
    bg: "bg-slate-100",
    fg: "text-slate-700",
    border: "border-slate-300",
    solid: "bg-slate-500",
    description: "Filed and awaiting municipal triage",
  },
  triaged: {
    label: "TRIAGED",
    icon: ClipboardCheck,
    bg: "bg-amber-100",
    fg: "text-amber-800",
    border: "border-amber-300",
    solid: "bg-amber-500",
    description: "Reviewed and open for contractor bids",
  },
  assigned: {
    label: "ASSIGNED",
    icon: UserCheck,
    bg: "bg-blue-100",
    fg: "text-blue-800",
    border: "border-blue-300",
    solid: "bg-blue-600",
    description: "Contractor selected and work order issued",
  },
  in_progress: {
    label: "IN PROGRESS",
    icon: Hammer,
    bg: "bg-indigo-100",
    fg: "text-indigo-800",
    border: "border-indigo-300",
    solid: "bg-indigo-600",
    description: "Field work actively underway",
  },
  resolved: {
    label: "RESOLVED",
    icon: CheckCircle2,
    bg: "bg-emerald-100",
    fg: "text-emerald-800",
    border: "border-emerald-300",
    solid: "bg-emerald-600",
    description: "Work completed with verified proof",
  },
  overdue: {
    label: "OVERDUE",
    icon: AlarmClock,
    bg: "bg-rose-100",
    fg: "text-rose-800",
    border: "border-rose-300",
    solid: "bg-rose-600",
    description: "SLA resolution window has elapsed",
  },
};

// Priority Chips Configuration (design-system.md §2.3)
export const PRIORITY_CONFIG: Record<
  PriorityLevel,
  {
    label: string;
    slaHours: number;
    badgeClass: string;
    outlineClass: string;
    dotClass: string;
  }
> = {
  low: {
    label: "Low",
    slaHours: 72,
    badgeClass: "bg-slate-50 text-slate-700 border-slate-300",
    outlineClass: "border-slate-400 text-slate-700 bg-white",
    dotClass: "bg-slate-500",
  },
  medium: {
    label: "Medium",
    slaHours: 48,
    badgeClass: "bg-amber-50 text-amber-800 border-amber-300",
    outlineClass: "border-amber-400 text-amber-800 bg-white",
    dotClass: "bg-amber-500",
  },
  high: {
    label: "High",
    slaHours: 24,
    badgeClass: "bg-indigo-50 text-indigo-800 border-indigo-300",
    outlineClass: "border-indigo-400 text-indigo-800 bg-white",
    dotClass: "bg-indigo-600",
  },
  critical: {
    label: "Critical",
    slaHours: 12,
    badgeClass: "bg-rose-50 text-rose-800 border-rose-300",
    outlineClass: "border-rose-400 text-rose-800 bg-white",
    dotClass: "bg-rose-600",
  },
};

// Bid Status Configuration (design-system.md §2.3)
export const BID_STATUS_CONFIG: Record<
  BidStatus,
  {
    label: string;
    icon: typeof Clock;
    badgeClass: string;
  }
> = {
  submitted: {
    label: "Submitted",
    icon: Clock,
    badgeClass: "bg-slate-100 text-slate-700 border-slate-300",
  },
  awarded: {
    label: "Awarded",
    icon: CheckCircle2,
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-300",
  },
  rejected: {
    label: "Rejected",
    icon: XCircle,
    badgeClass: "bg-rose-100 text-rose-800 border-rose-300",
  },
};

// Verification Status Configuration (design-system.md §2.3)
export const VERIFICATION_STATUS_CONFIG: Record<
  ProfileStatus,
  {
    label: string;
    icon: typeof AlertTriangle;
    badgeClass: string;
  }
> = {
  pending: {
    label: "Pending Verification",
    icon: Clock,
    badgeClass: "bg-amber-100 text-amber-800 border-amber-300",
  },
  approved: {
    label: "Verified & Approved",
    icon: CheckCircle2,
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-300",
  },
  rejected: {
    label: "Verification Rejected",
    icon: XCircle,
    badgeClass: "bg-rose-100 text-rose-800 border-rose-300",
  },
};

// Time & Formatting Helpers
export function formatRelativeTime(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatAbsoluteDateTime(dateString: string): string {
  const date = new Date(dateString);
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}
