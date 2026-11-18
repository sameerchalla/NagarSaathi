import { PriorityLevel } from "@/types/domain";

export interface SlaInfo {
  deadline: Date;
  totalDurationHours: number;
  remainingMs: number;
  percentageRemaining: number;
  isOverdue: boolean;
  urgencyBand: "normal" | "warning" | "critical" | "overdue";
  formattedCountdown: string;
}

export function getSlaDurationHours(priority: PriorityLevel | null): number {
  switch (priority) {
    case "critical":
      return 12;
    case "high":
      return 24;
    case "medium":
      return 48;
    case "low":
    default:
      return 72; // Default 72-hour clock for low or untriaged (priority is null)
  }
}

export function getSlaDeadline(createdAt: string, priority: PriorityLevel | null): Date {
  const created = new Date(createdAt);
  const durationHours = getSlaDurationHours(priority);
  return new Date(created.getTime() + durationHours * 60 * 60 * 1000);
}

export function calculateSlaInfo(
  createdAt: string,
  priority: PriorityLevel | null,
  now = new Date()
): SlaInfo {
  const created = new Date(createdAt);
  const durationHours = getSlaDurationHours(priority);
  const totalDurationMs = durationHours * 60 * 60 * 1000;
  const deadline = new Date(created.getTime() + totalDurationMs);
  const remainingMs = deadline.getTime() - now.getTime();
  const percentageRemaining = Math.max(0, Math.min(100, (remainingMs / totalDurationMs) * 100));

  const isOverdue = remainingMs <= 0;
  let urgencyBand: SlaInfo["urgencyBand"] = "normal";

  if (isOverdue) {
    urgencyBand = "overdue";
  } else if (percentageRemaining <= 20) {
    urgencyBand = "critical";
  } else if (percentageRemaining <= 50) {
    urgencyBand = "warning";
  }

  // Format countdown string
  let formattedCountdown = "";
  if (isOverdue) {
    const overdueMs = Math.abs(remainingMs);
    const overdueHours = Math.floor(overdueMs / (1000 * 60 * 60));
    const overdueMins = Math.floor((overdueMs % (1000 * 60 * 60)) / (1000 * 60));
    if (overdueHours > 0) {
      formattedCountdown = `-${overdueHours}h ${overdueMins}m`;
    } else {
      formattedCountdown = `-${overdueMins}m`;
    }
  } else {
    const hours = Math.floor(remainingMs / (1000 * 60 * 60));
    const mins = Math.floor((remainingMs % (1000 * 60 * 60)) / (1000 * 60));
    const secs = Math.floor((remainingMs % (1000 * 60)) / 1000);

    if (hours > 0) {
      formattedCountdown = `${hours}h ${mins}m`;
    } else {
      formattedCountdown = `${mins}m ${secs}s`;
    }
  }

  return {
    deadline,
    totalDurationHours: durationHours,
    remainingMs,
    percentageRemaining,
    isOverdue,
    urgencyBand,
    formattedCountdown,
  };
}
