"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/grievances/status-badge";
import { PriorityChip } from "@/components/grievances/priority-chip";
import { SlaCountdown } from "@/components/sla/sla-countdown";
import { EmptyState } from "@/components/shared/empty-state";
import { Briefcase, MapPin, ArrowRight, Play, CheckCircle, Loader2 } from "lucide-react";
import { formatRelativeTime } from "@/lib/utils";
import { getContractorWorkOrders } from "@/actions/contractors";
import { useRealtime } from "@/hooks/use-realtime";

export default function ContractorWorkOrdersPage() {
  const [loading, setLoading] = useState(true);
  const [workOrders, setWorkOrders] = useState<any[]>([]);

  const loadData = useCallback(async () => {
    try {
      const res = await getContractorWorkOrders();
      if (res.ok && res.data) {
        setWorkOrders(res.data);
      } else {
        setWorkOrders([]);
      }
    } catch {
      setWorkOrders([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Realtime updates
  useRealtime({
    table: "grievances",
    onReconcile: loadData,
  });

  if (loading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center space-y-3">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-xs text-slate-500">Loading awarded work orders...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Awarded Work Orders
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Execute repairs, mobilize crews on site, and upload verified completion evidence.
          </p>
        </div>

        <span className="text-xs font-mono font-bold bg-white border border-slate-200 px-3 py-1.5 rounded-md shadow-2xs self-start sm:self-auto">
          {workOrders.length} total orders
        </span>
      </div>

      {workOrders.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No active work orders"
          description="You currently have no awarded work orders. Submit competitive bids on triaged complaints to win municipal dispatch orders."
          actionLabel="View Opportunities"
          onAction={() => window.location.assign("/dashboard/contractor/opportunities")}
        />
      ) : (
        <div className="space-y-4">
          {workOrders.map((wo) => {
            const isAssigned = wo.status === "assigned";
            const isInProgress = wo.status === "in_progress";
            const isResolved = wo.status === "resolved";
            const catName = wo.categories?.name || wo.category_name || "Civic Defect";

            return (
              <Card
                key={wo.id}
                className="border-slate-200 shadow-2xs hover:shadow-elevation-1 transition-all overflow-hidden"
              >
                <CardHeader className="p-5 pb-3 bg-slate-50/50 border-b border-slate-100">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-base text-slate-900">
                          {catName}
                        </span>
                        <StatusBadge status={wo.status} size="sm" />
                        <PriorityChip priority={wo.priority} />
                        <span className="text-xs font-mono text-slate-400">#{wo.id}</span>
                      </div>

                      <div className="flex items-center gap-3 text-xs text-slate-500 flex-wrap">
                        <span className="flex items-center gap-1 font-semibold text-slate-700">
                          <MapPin className="h-3.5 w-3.5 text-primary" />
                          <span>{wo.zone}</span>
                        </span>
                        <span>·</span>
                        <span>Assigned {formatRelativeTime(wo.updated_at || wo.created_at)}</span>
                      </div>
                    </div>

                    <SlaCountdown createdAt={wo.created_at} priority={wo.priority} />
                  </div>
                </CardHeader>

                <CardContent className="p-5 space-y-4">
                  <p className="text-xs sm:text-sm text-slate-700 line-clamp-2 leading-relaxed">
                    {wo.description}
                  </p>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 flex-wrap gap-2">
                    <span className="text-xs text-slate-500">
                      {isAssigned && "Next step: Mobilize crew and click Start Work."}
                      {isInProgress && "Next step: Execute field repair and upload fix proof."}
                      {isResolved && "Work order successfully executed and verified."}
                    </span>

                    <div className="flex items-center gap-2">
                      <Link href={`/dashboard/contractor/work-orders/${wo.id}`}>
                        <Button
                          variant={isAssigned ? "primary" : isInProgress ? "secondary" : "outline"}
                          size="sm"
                          className="font-bold text-xs gap-1.5 shadow-2xs"
                        >
                          {isAssigned && <Play className="h-3.5 w-3.5" />}
                          {isInProgress && <CheckCircle className="h-3.5 w-3.5 text-emerald-600" />}
                          <span>
                            {isAssigned
                              ? "Start Work"
                              : isInProgress
                              ? "Submit Fix Confirmation"
                              : "View Work Record"}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
