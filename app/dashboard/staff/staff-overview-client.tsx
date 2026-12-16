"use client";

import React, { useState, useCallback } from "react";
import Link from "next/link";
import { getCurrentUser } from "@/actions/auth";
import { getStaffDashboardData, getCategoriesAndZones } from "@/actions/grievances";
import { useRealtime } from "@/hooks/use-realtime";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/grievances/status-badge";
import { PriorityChip } from "@/components/grievances/priority-chip";
import { SlaCountdown } from "@/components/sla/sla-countdown";
import {
  AlertTriangle,
  ArrowRight,
  MapPin,
  ListFilter,
  CheckCircle2,
} from "lucide-react";
import { formatRelativeTime } from "@/lib/utils";

export interface StaffDashboardData {
  filedCount: number;
  triagedCount: number;
  assignedCount: number;
  inProgressCount: number;
  resolvedCount: number;
  overdueCount: number;
  urgentGrievances: any[];
}

export interface StaffOverviewClientProps {
  initialUser: { id: string; name: string; email: string } | null;
  initialData: StaffDashboardData | null;
  initialCategories: { id: string; name: string }[];
}

export function StaffOverviewClient({
  initialUser,
  initialData,
  initialCategories,
}: StaffOverviewClientProps) {
  const [currentUser, setCurrentUser] = useState<{ id: string; name: string; email: string } | null>(
    initialUser
  );
  const [liveData, setLiveData] = useState<StaffDashboardData | null>(initialData);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>(initialCategories);

  const fetchStaffData = useCallback(async () => {
    try {
      const [userRes, dashRes, refRes] = await Promise.all([
        getCurrentUser(),
        getStaffDashboardData(),
        getCategoriesAndZones(),
      ]);

      if (userRes.ok && userRes.data) {
        setCurrentUser(userRes.data);
      }
      if (dashRes.ok && dashRes.data) {
        setLiveData(dashRes.data);
      }
      if (refRes.ok && refRes.data?.categories?.length) {
        setCategories(refRes.data.categories);
      }
    } catch {
      // Handled via state
    }
  }, []);

  // Realtime updates for municipal staff queue (no mount fetch; runs only on Supabase realtime events)
  useRealtime(
    "staff:desk",
    [{ table: "grievances", event: "*" }],
    () => {
      fetchStaffData();
    },
    undefined,
    () => {
      fetchStaffData();
    }
  );

  const filedCount = liveData?.filedCount ?? 0;
  const triagedCount = liveData?.triagedCount ?? 0;
  const assignedCount = liveData?.assignedCount ?? 0;
  const inProgressCount = liveData?.inProgressCount ?? 0;
  const resolvedCount = liveData?.resolvedCount ?? 0;
  const overdueCount = liveData?.overdueCount ?? 0;
  const urgentGrievances = liveData?.urgentGrievances ?? [];

  const getCategoryName = (g: any) => {
    return (
      g.categories?.name ||
      categories.find((c) => c.id === g.category_id)?.name ||
      g.category_name ||
      "Civic Defect"
    );
  };

  return (
    <div className="space-y-8 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Municipal Operations Desk
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Logged in as{" "}
            <strong className="text-slate-900">{currentUser?.name || "Municipal Officer"}</strong>{" "}
            (Triage &amp; Dispatch Officer).
          </p>
        </div>

        <Link href="/dashboard/staff/queue" className="shrink-0">
          <Button size="lg" className="gap-2 shadow-sm font-bold w-full sm:w-auto">
            <ListFilter className="h-5 w-5" />
            <span>Open Triage Queue</span>
          </Button>
        </Link>
      </div>

      {/* Operational KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 sm:gap-4">
        {/* Filed */}
        <Card className="border-l-4 border-l-slate-400 p-4 min-w-0">
          <div className="text-xs font-bold text-slate-500 uppercase">Filed</div>
          <div className="text-2xl font-extrabold text-slate-900 font-mono mt-1">{filedCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Awaiting Triage</div>
        </Card>

        {/* Triaged */}
        <Card className="border-l-4 border-l-amber-400 p-4 min-w-0">
          <div className="text-xs font-bold text-slate-500 uppercase">Triaged</div>
          <div className="text-2xl font-extrabold text-amber-700 font-mono mt-1">
            {triagedCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Open For Bids</div>
        </Card>

        {/* Assigned */}
        <Card className="border-l-4 border-l-sky-500 p-4 min-w-0">
          <div className="text-xs font-bold text-slate-500 uppercase">Assigned</div>
          <div className="text-2xl font-extrabold text-sky-700 font-mono mt-1">
            {assignedCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Contractor Awarded</div>
        </Card>

        {/* In Progress */}
        <Card className="border-l-4 border-l-indigo-500 p-4 min-w-0">
          <div className="text-xs font-bold text-slate-500 uppercase">In Progress</div>
          <div className="text-2xl font-extrabold text-indigo-700 font-mono mt-1">
            {inProgressCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Work Underway</div>
        </Card>

        {/* Resolved */}
        <Card className="border-l-4 border-l-emerald-500 p-4 min-w-0">
          <div className="text-xs font-bold text-slate-500 uppercase">Resolved</div>
          <div className="text-2xl font-extrabold text-emerald-700 font-mono mt-1">
            {resolvedCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Fix Completed</div>
        </Card>

        {/* Overdue */}
        <Card className="border-l-4 border-l-rose-500 p-4 bg-rose-50/30 min-w-0">
          <div className="text-xs font-bold text-rose-700 uppercase flex items-center gap-1">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>Overdue</span>
          </div>
          <div className="text-2xl font-extrabold text-rose-700 font-mono mt-1">
            {overdueCount}
          </div>
          <div className="text-[11px] text-rose-600 mt-0.5">SLA Breached</div>
        </Card>
      </div>

      {/* Priority Action Queue Section */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">
              Action Priority Shortlist
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Grievances requiring immediate triage or nearing SLA resolution breach.
            </p>
          </div>

          <Link
            href="/dashboard/staff/queue"
            className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 shrink-0"
          >
            <span>View Full Queue</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {urgentGrievances.length === 0 ? (
          <Card className="p-8 text-center border-dashed border-slate-200">
            <div className="max-w-md mx-auto space-y-2">
              <CheckCircle2 className="h-8 w-8 text-emerald-600 mx-auto" />
              <h3 className="text-sm font-bold text-slate-900">All Grievances Addressed</h3>
              <p className="text-xs text-slate-500">
                There are currently no urgent or overdue complaints requiring immediate triage
                action.
              </p>
            </div>
          </Card>
        ) : (
          <div className="space-y-3">
            {urgentGrievances.map((g) => (
              <Link
                key={g.id}
                href={`/dashboard/staff/grievances/${g.id}`}
                className="block group"
              >
                <div className="p-4 sm:p-5 rounded-lg border border-slate-200 bg-white hover:border-primary/50 hover:shadow-elevation-1 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-slate-900 group-hover:text-primary transition-colors">
                        {getCategoryName(g)}
                      </span>
                      <StatusBadge status={g.status} size="sm" />
                      <PriorityChip priority={g.priority} />
                      <span className="text-xs font-mono text-slate-400">#{g.id}</span>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-700 line-clamp-1 leading-relaxed">
                      {g.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span className="flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span>{g.zone}</span>
                      </span>
                      <span className="hidden sm:inline">·</span>
                      <span>Filed {formatRelativeTime(g.created_at)}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <SlaCountdown createdAt={g.created_at} priority={g.priority} />
                    <div className="p-2 rounded-full bg-slate-50 group-hover:bg-primary/10 text-slate-400 group-hover:text-primary transition-colors">
                      <ArrowRight className="h-4 w-4" />
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
