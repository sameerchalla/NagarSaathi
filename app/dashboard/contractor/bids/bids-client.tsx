"use client";

import React, { useState, useCallback, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { BidStatusBadge } from "@/components/grievances/bid-status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { Clock, ArrowRight, Briefcase, MapPin } from "lucide-react";
import { formatRelativeTime } from "@/lib/utils";
import { getContractorBids } from "@/actions/bids";
import { useRealtime } from "@/hooks/use-realtime";

export function ContractorBidsClient({ initialBids }: { initialBids: any[] }) {
  const router = useRouter();
  const [bidsList, setBidsList] = useState<any[]>(initialBids);

  useEffect(() => {
    setBidsList(initialBids);
  }, [initialBids]);

  const loadData = useCallback(async () => {
    try {
      const res = await getContractorBids();
      if (res.ok && res.data) {
        setBidsList(res.data);
      }
    } catch {
      // Ignore transient errors during background reconciliation
    }
  }, []);

  useRealtime({
    table: "contractor_bids",
    onReconcile: loadData,
  });

  return (
    <div className="space-y-6 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            My Submitted Bids
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Track evaluation outcomes on all municipal contract proposals.
          </p>
        </div>

        <Link href="/dashboard/contractor/opportunities" className="shrink-0">
          <Button size="md" className="gap-2 font-bold shadow-sm w-full sm:w-auto">
            <Briefcase className="h-4 w-4" />
            <span>Browse Opportunities</span>
          </Button>
        </Link>
      </div>

      {bidsList.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="No bids submitted yet"
          description="You haven't submitted bids on any open grievances. Browse active opportunities in your trade and zones to bid."
          actionLabel="View Open Opportunities"
          onAction={() => router.push("/dashboard/contractor/opportunities")}
        />
      ) : (
        <div className="space-y-4">
          {bidsList.map((bid) => {
            const grievance = bid.grievances;
            const categoryName =
              grievance?.categories?.name || grievance?.category_name || "Civic Work";
            const isAwarded = bid.status === "awarded";
            const isRejected = bid.status === "rejected";

            return (
              <Card
                key={bid.id}
                className={`border shadow-2xs hover:shadow-elevation-1 transition-all ${
                  isAwarded
                    ? "border-emerald-300 bg-emerald-50/20"
                    : isRejected
                      ? "border-slate-200 bg-slate-50/50 opacity-75"
                      : "border-slate-200 bg-white"
                }`}
              >
                <CardHeader className="p-5 pb-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-base text-slate-900">
                          {categoryName}
                        </span>
                        <BidStatusBadge status={bid.status} />
                        <span className="text-xs font-mono text-slate-400 break-all">#{bid.id}</span>
                      </div>
                      <div className="flex items-center gap-x-3 gap-y-1 text-xs text-slate-500 flex-wrap">
                        {grievance && (
                          <span className="flex items-center gap-1 text-slate-700">
                            <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
                            <span>{grievance.zone}</span>
                          </span>
                        )}
                        <span>·</span>
                        <span>Submitted {formatRelativeTime(bid.created_at)}</span>
                      </div>
                    </div>

                    {isAwarded && (
                      <Link href={`/dashboard/contractor/work-orders/${bid.grievance_id}`} className="shrink-0">
                        <Button size="sm" className="font-bold text-xs gap-1.5 shadow-sm">
                          <span>Execute Work Order</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="p-5 pt-0 space-y-3">
                  <div className="p-3 bg-white rounded border border-slate-200 text-xs text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                    {bid.bid_notes}
                  </div>

                  {grievance && (
                    <div className="text-xs text-slate-500 line-clamp-1">
                      <strong>Complaint summary:</strong> {grievance.description}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
