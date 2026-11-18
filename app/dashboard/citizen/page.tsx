"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { getCitizenDashboardData, getCategoriesAndZones } from "@/actions/grievances";
import { getCurrentUser } from "@/actions/auth";
import { useRealtime } from "@/hooks/use-realtime";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/grievances/status-badge";
import { PriorityChip } from "@/components/grievances/priority-chip";
import { EmptyState } from "@/components/shared/empty-state";
import { SkeletonCard, SkeletonTableRows } from "@/components/shared/skeleton";
import {
  PlusCircle,
  FileText,
  Clock,
  CheckCircle2,
  ArrowRight,
  MapPin,
  Calendar,
} from "lucide-react";
import { formatRelativeTime } from "@/lib/utils";

export default function CitizenOverviewPage() {
  const [isLoading, setIsLoading] = useState(true);
  const [userName, setUserName] = useState<string>("");
  const [liveData, setLiveData] = useState<{
    myGrievances: any[];
    stats: { openCount: number; inProgressCount: number; resolvedCount: number };
  } | null>(null);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);

  const fetchData = useCallback(async () => {
    try {
      const [dashRes, refRes, userRes] = await Promise.all([
        getCitizenDashboardData(),
        getCategoriesAndZones(),
        getCurrentUser(),
      ]);

      if (userRes.ok && userRes.data?.name) {
        setUserName(userRes.data.name);
      }
      if (dashRes.ok && dashRes.data) {
        setLiveData(dashRes.data);
      }
      if (refRes.ok && refRes.data?.categories?.length) {
        setCategories(refRes.data.categories);
      }
    } catch {
      // In local demo or offline mode, fall back to prototype store
      // Handle network error
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Realtime subscription for grievance status updates
  useRealtime(
    "citizen:overview",
    [{ table: "grievances", event: "*" }],
    () => { fetchData(); },
    undefined,
    () => { fetchData(); }
  );

  const myGrievances = liveData?.myGrievances || [];
  const openCount = liveData?.stats.openCount || 0;
  const inProgressCount = liveData?.stats.inProgressCount || 0;
  const resolvedCount = liveData?.stats.resolvedCount || 0;

  const recentGrievances = myGrievances.slice(0, 5);

  const getCategoryName = (catId: string) => {
    return categories.find((c) => c.id === catId)?.name || "Civic Issue";
  };

  return (
    <div className="space-y-8">
      {/* Header with Greeting & Primary CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Citizen Dashboard
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Welcome back{userName ? `, ${userName}` : ""}. Track your submitted civic reports and resolutions.
          </p>
        </div>

        <Link href="/dashboard/citizen/grievances/new">
          <Button size="lg" className="gap-2 shadow-sm font-bold w-full sm:w-auto">
            <PlusCircle className="h-5 w-5" />
            <span>File a Grievance</span>
          </Button>
        </Link>
      </div>

      {isLoading && !liveData ? (
        <div className="space-y-6">
          <SkeletonCard />
          <SkeletonTableRows rows={4} />
        </div>
      ) : (
        <>
          {/* Summary Statistics Cards (screen-specs.md §3.1) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border-l-4 border-l-amber-500 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Open Reports
              </div>
              <div className="text-3xl font-extrabold text-slate-900 font-mono mt-1">
                {openCount}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Filed, Triaged or Assigned</div>
            </div>
            <div className="h-12 w-12 rounded-full bg-amber-50 text-amber-700 flex items-center justify-center">
              <Clock className="h-6 w-6" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-indigo-500 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                In Progress
              </div>
              <div className="text-3xl font-extrabold text-slate-900 font-mono mt-1">
                {inProgressCount}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Contractor mobilized on site</div>
            </div>
            <div className="h-12 w-12 rounded-full bg-indigo-50 text-indigo-700 flex items-center justify-center">
              <FileText className="h-6 w-6" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-emerald-500 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Resolved
              </div>
              <div className="text-3xl font-extrabold text-slate-900 font-mono mt-1">
                {resolvedCount}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Verified with photo proof</div>
            </div>
            <div className="h-12 w-12 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <CheckCircle2 className="h-6 w-6" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Grievances List */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">
            Recent Grievance Submissions
          </h2>
          {myGrievances.length > 5 && (
            <Link
              href="/dashboard/citizen/grievances"
              className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
            >
              <span>View all ({myGrievances.length})</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>

        {myGrievances.length === 0 ? (
          <EmptyState
            title="No grievances filed yet"
            description="Have you spotted a pothole, broken streetlight, or water leakage? File a report in under 3 minutes with photographic proof."
            actionLabel="File Your First Grievance"
            onAction={() => window.location.assign("/dashboard/citizen/grievances/new")}
          />
        ) : (
          <div className="space-y-3">
            {recentGrievances.map((g: any) => (
              <Link
                key={g.id}
                href={`/dashboard/citizen/grievances/${g.id}`}
                className="block group"
              >
                <div className="p-4 sm:p-5 rounded-lg border border-slate-200 bg-white hover:border-primary/50 hover:shadow-elevation-1 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-slate-900 group-hover:text-primary transition-colors">
                        {getCategoryName(g.category_id)}
                      </span>
                      <StatusBadge status={g.status} size="sm" />
                      <PriorityChip priority={g.priority} />
                    </div>

                    <p className="text-xs sm:text-sm text-slate-600 line-clamp-2 leading-relaxed">
                      {g.description}
                    </p>

                    <div className="flex items-center gap-4 text-xs text-slate-500 pt-0.5">
                      <span className="flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-slate-400" />
                        <span>{g.zone}</span>
                      </span>
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" />
                        <span>{formatRelativeTime(g.created_at)}</span>
                      </span>
                      {g.assigned_contractor_name && (
                        <span className="text-teal-700 font-semibold hidden md:inline">
                          Assigned: {g.assigned_contractor_name}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                    <span className="text-xs font-semibold text-primary opacity-0 group-hover:opacity-100 transition-opacity hidden sm:inline">
                      View Progress
                    </span>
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
    </>
  )}
</div>
);
}
