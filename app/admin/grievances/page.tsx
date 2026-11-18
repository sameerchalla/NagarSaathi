"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { StatusBadge } from "@/components/grievances/status-badge";
import { PriorityChip } from "@/components/grievances/priority-chip";
import { SlaCountdown } from "@/components/sla/sla-countdown";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { Eye, Search, ArrowRight, Loader2, FileText } from "lucide-react";
import { getAdminGrievances } from "@/actions/admin";
import { getCategoriesAndZones } from "@/actions/grievances";
import { useRealtime } from "@/hooks/use-realtime";

export default function AdminGrievanceOversightPage() {
  const [loading, setLoading] = useState(true);
  const [grievancesList, setGrievancesList] = useState<any[]>([]);
  const [totalCount, setTotalCount] = useState(0);

  const [categoriesList, setCategoriesList] = useState<any[]>([]);
  const [zonesList, setZonesList] = useState<any[]>([]);

  const [search, setSearch] = useState("");
  const [selectedZone, setSelectedZone] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState("all");

  const loadData = useCallback(async () => {
    try {
      const [grievanceRes, metaRes] = await Promise.all([
        getAdminGrievances({
          search: search.trim() || undefined,
          zone: selectedZone !== "all" ? selectedZone : undefined,
          status: selectedStatus !== "all" ? selectedStatus : undefined,
        }),
        getCategoriesAndZones(),
      ]);

      if (metaRes.ok && metaRes.data) {
        setCategoriesList(metaRes.data.categories || []);
        setZonesList(metaRes.data.zones || []);
      }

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
    loadData();
  }, [loadData]);

  // Realtime updates
  useRealtime({
    table: "grievances",
    onReconcile: loadData,
  });

  const getCategoryName = (g: any) => {
    return g.categories?.name || g.category_name || (categoriesList.find((c) => c.id === g.category_id)?.name) || "Civic Defect";
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Grievance Oversight & Audit Log
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Supervisory audit visibility across all municipal zones, lifecycle transitions, and repair records.
          </p>
        </div>

        <span className="text-xs font-mono font-bold bg-white border border-slate-200 px-3 py-1.5 rounded-md shadow-2xs self-start sm:self-auto">
          {totalCount} total records
        </span>
      </div>

      {/* Filter bar */}
      <div className="p-4 rounded-lg bg-white border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 shadow-2xs">
        <div className="relative">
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
          className="min-h-[44px] rounded-sm border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary"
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
          className="min-h-[44px] rounded-sm border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="all">All Lifecycle Statuses</option>
          <option value="filed">Filed</option>
          <option value="triaged">Triaged</option>
          <option value="assigned">Assigned</option>
          <option value="in_progress">In Progress</option>
          <option value="resolved">Resolved</option>
        </select>
      </div>

      {/* Oversight Table */}
      {loading ? (
        <div className="py-24 flex flex-col items-center justify-center space-y-3">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-xs text-slate-500">Loading grievance oversight records...</p>
        </div>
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
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-3.5 px-4">Ticket</th>
                  <th className="py-3.5 px-4">Category & Scope</th>
                  <th className="py-3.5 px-4">Zone</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Priority & SLA</th>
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
                      <div className="font-bold text-slate-900">
                        {getCategoryName(g)}
                      </div>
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
        </div>
      )}
    </div>
  );
}
