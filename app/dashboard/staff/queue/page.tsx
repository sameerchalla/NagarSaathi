"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import Link from "next/link";
import { getStaffQueue, getCategoriesAndZones } from "@/actions/grievances";
import { useRealtime } from "@/hooks/use-realtime";
import { StatusBadge } from "@/components/grievances/status-badge";
import { PriorityChip } from "@/components/grievances/priority-chip";
import { SlaCountdown } from "@/components/sla/sla-countdown";
import { calculateSlaInfo } from "@/lib/sla";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import { SkeletonTableRows } from "@/components/shared/skeleton";
import {
  Search,
  Filter,
  X,
  ArrowRight,
  RotateCcw,
} from "lucide-react";
import { formatRelativeTime, cn } from "@/lib/utils";

export default function StaffTriageQueuePage() {
  const [liveGrievances, setLiveGrievances] = useState<any[] | null>(null);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [zones, setZones] = useState<{ name: string }[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Search & Filter State
  const [search, setSearch] = useState("");
  const [selectedZone, setSelectedZone] = useState<string>("all");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedPriority, setSelectedPriority] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("pending_action"); // default: filed + triaged
  const [sortBy, setSortBy] = useState<"sla" | "newest" | "oldest">("sla");

  const fetchQueue = useCallback(async () => {
    try {
      const [queueRes, refRes] = await Promise.all([
        getStaffQueue({
          search,
          zone: selectedZone,
          categoryId: selectedCategory,
          priority: selectedPriority,
          status: selectedStatus,
        }),
        getCategoriesAndZones(),
      ]);

      if (queueRes.ok && queueRes.data) {
        setLiveGrievances(queueRes.data);
      } else {
        setLiveGrievances([]);
      }
      if (refRes.ok && refRes.data) {
        if (refRes.data.categories?.length) setCategories(refRes.data.categories);
        if (refRes.data.zones?.length) setZones(refRes.data.zones);
      }
    } catch {
      setLiveGrievances([]);
    } finally {
      setIsLoading(false);
    }
  }, [search, selectedZone, selectedCategory, selectedPriority, selectedStatus]);

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  useRealtime(
    "staff:queue",
    [{ table: "grievances", event: "*" }],
    () => { fetchQueue(); },
    undefined,
    () => { fetchQueue(); }
  );

  // Filtering & Sorting
  const filteredGrievances = useMemo(() => {
    const activeGrievances = liveGrievances || [];
    return activeGrievances
      .filter((g) => {
        // Search description or id
        if (search.trim()) {
          const q = search.toLowerCase();
          const matchDesc = g.description?.toLowerCase().includes(q);
          const matchId = g.id?.toLowerCase().includes(q);
          const matchZone = g.zone?.toLowerCase().includes(q);
          if (!matchDesc && !matchId && !matchZone) return false;
        }

        // Zone filter
        if (selectedZone !== "all" && g.zone !== selectedZone) return false;

        // Category filter
        if (selectedCategory !== "all" && g.category_id !== selectedCategory) return false;

        // Priority filter
        if (selectedPriority !== "all" && g.priority !== selectedPriority) return false;

        // Status filter (default: pending_action = filed or triaged)
        if (selectedStatus === "pending_action") {
          return g.status === "filed" || g.status === "triaged";
        } else if (selectedStatus !== "all") {
          return g.status === selectedStatus;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === "newest") {
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        }
        if (sortBy === "oldest") {
          return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        }

        // SLA urgency sort (default): Overdue items first, then least remaining SLA time
        const slaA = calculateSlaInfo(a.created_at, a.priority);
        const slaB = calculateSlaInfo(b.created_at, b.priority);

        if (slaA.isOverdue && !slaB.isOverdue) return -1;
        if (!slaA.isOverdue && slaB.isOverdue) return 1;

        return slaA.remainingMs - slaB.remainingMs;
      });
  }, [
    liveGrievances,
    search,
    selectedZone,
    selectedCategory,
    selectedPriority,
    selectedStatus,
    sortBy,
  ]);

  const resetFilters = () => {
    setSearch("");
    setSelectedZone("all");
    setSelectedCategory("all");
    setSelectedPriority("all");
    setSelectedStatus("pending_action");
    setSortBy("sla");
  };

  const getCategoryName = (id: string, g?: any) => {
    return categories.find((c) => c.id === id)?.name || g?.category_name || g?.categories?.name || "Civic Defect";
  };

  const hasActiveFilters =
    search.trim() !== "" ||
    selectedZone !== "all" ||
    selectedCategory !== "all" ||
    selectedPriority !== "all" ||
    selectedStatus !== "pending_action";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Municipal Triage Queue
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Prioritize civic complaints, assign response priority, and dispatch verified contractors.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <span className="text-xs font-mono font-bold bg-white border border-slate-200 px-3 py-1.5 rounded-md shadow-2xs">
            {filteredGrievances.length} tickets matching
          </span>
        </div>
      </div>

      {/* Filter and Search Bar (screen-specs.md §4.2, components.md §6) */}
      <div className="p-4 rounded-lg bg-white border border-slate-200 shadow-2xs space-y-3">
        {/* Top Search Input */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            type="text"
            placeholder="Search description, ID keywords, or ward location..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 pr-9 text-sm"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Multi-variable Filter Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-1">
          {/* Status Filter */}
          <div>
            <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
              Status Scope
            </label>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="w-full min-h-[40px] rounded-sm border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="pending_action">Pending Action (Filed + Triaged)</option>
              <option value="all">All Statuses</option>
              <option value="filed">Filed (Untriaged)</option>
              <option value="triaged">Triaged (Open for Bids)</option>
              <option value="assigned">Assigned</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
            </select>
          </div>

          {/* Category Filter */}
          <div>
            <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
              Category
            </label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full min-h-[40px] rounded-sm border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Zone Filter */}
          <div>
            <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
              Municipal Zone
            </label>
            <select
              value={selectedZone}
              onChange={(e) => setSelectedZone(e.target.value)}
              className="w-full min-h-[40px] rounded-sm border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="all">All Zones (City-wide)</option>
              {zones.map((z) => (
                <option key={z.name} value={z.name}>
                  {z.name}
                </option>
              ))}
            </select>
          </div>

          {/* Priority Filter */}
          <div>
            <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
              Priority
            </label>
            <select
              value={selectedPriority}
              onChange={(e) => setSelectedPriority(e.target.value)}
              className="w-full min-h-[40px] rounded-sm border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="all">All Priorities</option>
              <option value="critical">Critical (12h SLA)</option>
              <option value="high">High (24h SLA)</option>
              <option value="medium">Medium (48h SLA)</option>
              <option value="low">Low (72h SLA)</option>
            </select>
          </div>

          {/* Sort By */}
          <div>
            <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
              Sort Sequence
            </label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="w-full min-h-[40px] rounded-sm border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="sla">SLA Urgency (Default)</option>
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
            </select>
          </div>
        </div>

        {/* Active Filter Clear indicator */}
        {hasActiveFilters && (
          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs text-slate-500">
            <span>Filtered view applied</span>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-primary hover:underline font-semibold"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset all filters</span>
            </button>
          </div>
        )}
      </div>

      {/* Main Queue Data Presentation */}
      {isLoading && !liveGrievances ? (
        <SkeletonTableRows rows={8} />
      ) : filteredGrievances.length === 0 ? (
        <EmptyState
          icon={Filter}
          title="No grievances match the active criteria"
          description="Try broadening your filter parameters, changing status scope, or clearing search keywords."
          actionLabel="Reset Queue Filters"
          onAction={resetFilters}
        />
      ) : (
        <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
          {/* Desktop Table View */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-3.5 px-4">Ticket</th>
                  <th className="py-3.5 px-4">Category</th>
                  <th className="py-3.5 px-4">Zone</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Priority</th>
                  <th className="py-3.5 px-4">SLA Countdown</th>
                  <th className="py-3.5 px-4">Filed</th>
                  <th className="py-3.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredGrievances.map((g) => {
                  const sla = calculateSlaInfo(g.created_at, g.priority);
                  return (
                    <tr
                      key={g.id}
                      className={cn(
                        "hover:bg-slate-50/80 transition-colors",
                        sla.isOverdue && "bg-rose-50/20 hover:bg-rose-50/40"
                      )}
                    >
                      <td className="py-3.5 px-4 font-mono text-xs font-bold text-slate-900">
                        #{g.id}
                      </td>

                      <td className="py-3.5 px-4 font-bold text-slate-800">
                        {getCategoryName(g.category_id, g)}
                      </td>

                      <td className="py-3.5 px-4 text-xs text-slate-600">
                        {g.zone}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <StatusBadge status={g.status} size="sm" />
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <PriorityChip priority={g.priority} />
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <SlaCountdown createdAt={g.created_at} priority={g.priority} />
                      </td>

                      <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                        {formatRelativeTime(g.created_at)}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <Link href={`/dashboard/staff/grievances/${g.id}`}>
                          <Button
                            variant={g.status === "filed" ? "primary" : "outline"}
                            size="sm"
                            className="text-xs font-bold gap-1 shadow-2xs"
                          >
                            <span>{g.status === "filed" ? "Triage" : "Workbench"}</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Card View (screen-specs.md §4.2) */}
          <div className="md:hidden divide-y divide-slate-100">
            {filteredGrievances.map((g) => {
              const sla = calculateSlaInfo(g.created_at, g.priority);
              return (
                <div
                  key={g.id}
                  className={cn(
                    "p-4 space-y-3",
                    sla.isOverdue && "border-l-4 border-l-rose-600 bg-rose-50/20"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-slate-900">
                        {getCategoryName(g.category_id, g)}
                      </div>
                      <div className="text-xs text-slate-400 font-mono">#{g.id}</div>
                    </div>
                    <StatusBadge status={g.status} size="sm" />
                  </div>

                  <p className="text-xs text-slate-600 line-clamp-2">
                    {g.description}
                  </p>

                  <div className="flex items-center gap-2 flex-wrap">
                    <PriorityChip priority={g.priority} />
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">SLA Countdown:</span>
                    <SlaCountdown createdAt={g.created_at} priority={g.priority} />
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                    <span className="text-slate-500">{g.zone}</span>
                    <Link href={`/dashboard/staff/grievances/${g.id}`}>
                      <Button variant="outline" size="sm" className="font-bold gap-1">
                        <span>Open Workbench</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
