"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { StatusBadge } from "@/components/grievances/status-badge";
import { PriorityChip } from "@/components/grievances/priority-chip";
import { SlaCountdown } from "@/components/sla/sla-countdown";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { SkeletonTableRows } from "@/components/shared/skeleton";
import { Eye, Search, ArrowRight } from "lucide-react";
import { getAdminGrievances } from "@/actions/admin";
import { useRealtime } from "@/hooks/use-realtime";

export interface AdminGrievancesClientProps {
  initialGrievances: any[];
  initialCategories: { id: string; name: string }[];
  initialZones: { name: string }[];
}

const INITIAL_QUERY_KEY = JSON.stringify({
  search: "",
  selectedZone: "all",
  selectedStatus: "all",
});

export function AdminGrievancesClient({
  initialGrievances,
  initialCategories,
  initialZones,
}: AdminGrievancesClientProps) {
  const [loading, setLoading] = useState(false);
  const [grievancesList, setGrievancesList] = useState<any[]>(initialGrievances);
  const [totalCount, setTotalCount] = useState(initialGrievances.length);

  const [categoriesList] = useState<{ id: string; name: string }[]>(initialCategories);
  const [zonesList] = useState<{ name: string }[]>(initialZones);

  const [search, setSearch] = useState("");
  const [selectedZone, setSelectedZone] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState("all");

  const lastQueryKeyRef = useRef<string>(INITIAL_QUERY_KEY);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const grievanceRes = await getAdminGrievances({
        search: search.trim() || undefined,
        zone: selectedZone !== "all" ? selectedZone : undefined,
        status: selectedStatus !== "all" ? selectedStatus : undefined,
      });

      if (grievanceRes.ok && grievanceRes.data) {
        setGrievancesList(grievanceRes.data);
        setTotalCount(grievanceRes.data.length);
      } else {
        setGrievancesList([]);
        setTotalCount(0);
      }
    } catch {
      setGrievancesList([]);
      setTotalCount(0);
    } finally {
      setLoading(false);
    }
  }, [search, selectedZone, selectedStatus]);

  useEffect(() => {
    const queryKey = JSON.stringify({ search, selectedZone, selectedStatus });
    if (lastQueryKeyRef.current === queryKey) {
      return;
    }
    lastQueryKeyRef.current = queryKey;
    loadData();
  }, [search, selectedZone, selectedStatus, loadData]);

  // Realtime updates (skips when no Supabase JWT)
  useRealtime({
    table: "grievances",
    onReconcile: loadData,
  });

  const getCategoryName = (g: any) => {
    return (
      g.categories?.name ||
      g.category_name ||
      categoriesList.find((c) => c.id === g.category_id)?.name ||
      "Civic Defect"
    );
  };

  return (
    <div className="space-y-6 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Grievance Oversight &amp; Audit Log
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Supervisory audit visibility across all municipal zones, lifecycle transitions, and
            repair records.
          </p>
        </div>

        <span className="text-xs font-mono font-bold bg-white border border-slate-200 px-3 py-1.5 rounded-md shadow-2xs self-start sm:self-auto shrink-0">
          {totalCount} total records
        </span>
      </div>

      {/* Filter bar */}
      <div className="p-4 rounded-lg bg-white border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 shadow-2xs">
        <div className="relative min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            type="text"
            placeholder="Search ticket description or ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 text-sm"
          />
        </div>

        <select
          value={selectedZone}
          onChange={(e) => setSelectedZone(e.target.value)}
          className="min-h-[44px] w-full rounded-sm border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="all">All Municipal Zones</option>
          {zonesList.map((z) => (
            <option key={z.name} value={z.name}>
              {z.name}
            </option>
          ))}
        </select>

        <select
          value={selectedStatus}
          onChange={(e) => setSelectedStatus(e.target.value)}
          className="min-h-[44px] w-full rounded-sm border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="all">All Lifecycle Statuses</option>
          <option value="filed">Filed</option>
          <option value="triaged">Triaged</option>
          <option value="assigned">Assigned</option>
          <option value="in_progress">In Progress</option>
          <option value="resolved">Resolved</option>
        </select>
      </div>

      {/* Oversight Table / Mobile Cards */}
      {loading ? (
        <SkeletonTableRows rows={6} />
      ) : grievancesList.length === 0 ? (
        <EmptyState
          icon={Eye}
          title="No grievances match this filter criteria"
          description="Adjust your search query or reset your zone/status filter."
          actionLabel="Clear Filters"
          onAction={() => {
            setSearch("");
            setSelectedZone("all");
            setSelectedStatus("all");
          }}
        />
      ) : (
        <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-3.5 px-4">Ticket</th>
                  <th className="py-3.5 px-4">Category &amp; Scope</th>
                  <th className="py-3.5 px-4">Zone</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Priority &amp; SLA</th>
                  <th className="py-3.5 px-4">Assigned Contractor</th>
                  <th className="py-3.5 px-4 text-right">Audit Drill-in</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {grievancesList.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-xs font-bold text-slate-700 whitespace-nowrap">
                      #{g.id}
                    </td>

                    <td className="py-3.5 px-4 max-w-xs">
                      <div className="font-bold text-slate-900">{getCategoryName(g)}</div>
                      <div className="text-xs text-slate-500 line-clamp-1 mt-0.5">
                        {g.description}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                      {g.zone}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusBadge status={g.status} size="sm" />
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap space-y-1">
                      <PriorityChip priority={g.priority} />
                      <div>
                        <SlaCountdown createdAt={g.created_at} priority={g.priority} />
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                      {g.assigned_contractor_name ? (
                        <span className="font-semibold text-teal-800">
                          {g.assigned_contractor_name}
                        </span>
                      ) : (
                        <span className="text-slate-400 italic">Unassigned</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <Link href={`/dashboard/staff/grievances/${g.id}`}>
                        <Button variant="outline" size="sm" className="text-xs font-semibold gap-1">
                          <span>Inspect History</span>
                          <ArrowRight className="h-3 w-3" />
                        </Button>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card Reflow */}
          <div className="md:hidden divide-y divide-slate-100">
            {grievancesList.map((g) => (
              <div key={g.id} className="p-4 space-y-3 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-slate-900 break-words">
                      {getCategoryName(g)}
                    </div>
                    <div className="text-xs font-mono text-slate-400 break-all">#{g.id}</div>
                  </div>
                  <div className="shrink-0">
                    <StatusBadge status={g.status} size="sm" />
                  </div>
                </div>

                <p className="text-xs text-slate-600 line-clamp-2">{g.description}</p>

                <div className="flex flex-wrap items-center gap-2">
                  <PriorityChip priority={g.priority} />
                  <SlaCountdown createdAt={g.created_at} priority={g.priority} />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                  <div className="min-w-0 text-slate-500">
                    <span>{g.zone}</span>
                    {g.assigned_contractor_name && (
                      <span className="block font-semibold text-teal-800 truncate">
                        {g.assigned_contractor_name}
                      </span>
                    )}
                  </div>
                  <Link href={`/dashboard/staff/grievances/${g.id}`}>
                    <Button variant="outline" size="sm" className="text-xs font-semibold gap-1">
                      <span>Inspect History</span>
                      <ArrowRight className="h-3 w-3" />
                    </Button>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
