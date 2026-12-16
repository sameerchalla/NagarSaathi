"use client";

import React, { useState, useCallback, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getCitizenGrievances, getCategoriesAndZones } from "@/actions/grievances";
import { useRealtime } from "@/hooks/use-realtime";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/grievances/status-badge";
import { PriorityChip } from "@/components/grievances/priority-chip";
import { EmptyState } from "@/components/shared/empty-state";
import { PlusCircle, MapPin, Calendar, ArrowRight, Filter } from "lucide-react";
import { formatRelativeTime, cn } from "@/lib/utils";

interface CitizenGrievancesClientProps {
  initialGrievances: any[];
  initialCategories: { id: string; name: string }[];
}

export function CitizenGrievancesClient({
  initialGrievances,
  initialCategories,
}: CitizenGrievancesClientProps) {
  const router = useRouter();
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [allGrievances, setAllGrievances] = useState<any[]>(initialGrievances);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>(initialCategories);

  useEffect(() => {
    setAllGrievances(initialGrievances);
  }, [initialGrievances]);

  useEffect(() => {
    setCategories(initialCategories);
  }, [initialCategories]);

  const fetchGrievances = useCallback(async () => {
    try {
      const [listRes, refRes] = await Promise.all([
        getCitizenGrievances("all"),
        getCategoriesAndZones(),
      ]);

      if (listRes.ok && listRes.data) {
        setAllGrievances(listRes.data);
      }
      if (refRes.ok && refRes.data?.categories?.length) {
        setCategories(refRes.data.categories);
      }
    } catch {
      // Ignore transient network errors during background reconciliation
    }
  }, []);

  useRealtime(
    "citizen:grievances",
    [{ table: "grievances", event: "*" }],
    () => {
      void fetchGrievances();
    },
    undefined,
    () => {
      void fetchGrievances();
    }
  );

  const filteredGrievances =
    selectedStatus === "all"
      ? allGrievances
      : allGrievances.filter((g) => g.status === selectedStatus);

  const getCategoryName = (g: any) => {
    return (
      g.categories?.name ||
      categories.find((c) => c.id === g.category_id)?.name ||
      "Civic Issue"
    );
  };

  const statusFilters = [
    { id: "all", label: "All Grievances" },
    { id: "filed", label: "Filed" },
    { id: "triaged", label: "Triaged" },
    { id: "assigned", label: "Assigned" },
    { id: "in_progress", label: "In Progress" },
    { id: "resolved", label: "Resolved" },
  ];

  return (
    <div className="space-y-6 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            My Grievances
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Track status progression and fix verifications for all reports you submitted.
          </p>
        </div>

        <Link href="/dashboard/citizen/grievances/new" className="shrink-0">
          <Button size="md" className="gap-2 shadow-sm font-bold w-full sm:w-auto">
            <PlusCircle className="h-4 w-4" />
            <span>File New Grievance</span>
          </Button>
        </Link>
      </div>

      {/* Filter Chips Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none max-w-full">
        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1.5 mr-1 shrink-0">
          <Filter className="h-3.5 w-3.5" />
          <span>Status:</span>
        </span>
        {statusFilters.map((f) => {
          const isSelected = selectedStatus === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setSelectedStatus(f.id)}
              className={cn(
                "px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors select-none min-h-[32px] border shrink-0",
                isSelected
                  ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
              )}
              aria-pressed={isSelected}
            >
              {f.label}
              {f.id !== "all" && (
                <span className="ml-1.5 opacity-70 text-[10px]">
                  ({allGrievances.filter((g) => g.status === f.id).length})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Grievances List */}
      {allGrievances.length === 0 ? (
        <EmptyState
          title="No grievances submitted yet"
          description="You haven't submitted any civic complaints yet. Tap below to report an issue in your ward."
          actionLabel="File a Grievance"
          onAction={() => router.push("/dashboard/citizen/grievances/new")}
        />
      ) : filteredGrievances.length === 0 ? (
        <EmptyState
          title="No grievances match this filter"
          description={`You do not have any grievances currently in "${selectedStatus.toUpperCase()}" status.`}
          actionLabel="Clear Filter"
          onAction={() => setSelectedStatus("all")}
        />
      ) : (
        <div className="space-y-3">
          {filteredGrievances.map((g) => (
            <Link
              key={g.id}
              href={`/dashboard/citizen/grievances/${g.id}`}
              className="block group"
            >
              <div className="p-4 sm:p-5 rounded-lg border border-slate-200 bg-white hover:border-primary/50 hover:shadow-elevation-1 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-2 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-slate-900 group-hover:text-primary transition-colors">
                      {getCategoryName(g)}
                    </span>
                    <StatusBadge status={g.status} size="sm" />
                    <PriorityChip priority={g.priority} />
                    <span className="text-xs font-mono text-slate-400 break-all">#{g.id}</span>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-700 line-clamp-2 leading-relaxed">
                    {g.description}
                  </p>

                  <div className="flex items-center gap-x-4 gap-y-1 text-xs text-slate-500 pt-1 flex-wrap">
                    <span className="flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span>{g.zone}</span>
                    </span>
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span>{formatRelativeTime(g.created_at)}</span>
                    </span>
                    {g.assigned_contractor_name && (
                      <span className="text-teal-700 font-semibold">
                        Assigned: {g.assigned_contractor_name}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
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
  );
}
