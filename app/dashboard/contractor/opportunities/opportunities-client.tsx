"use client";

import React, { useState, useCallback, useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "@/components/ui/card";
import { StatusBadge } from "@/components/grievances/status-badge";
import { PriorityChip } from "@/components/grievances/priority-chip";
import { SlaCountdown } from "@/components/sla/sla-countdown";
import { EmptyState } from "@/components/shared/empty-state";
import {
  Briefcase,
  MapPin,
  Lock,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";
import { formatRelativeTime } from "@/lib/utils";
import { getContractorOpportunities, getContractorProfile } from "@/actions/contractors";
import { getContractorBids } from "@/actions/bids";
import { useRealtime } from "@/hooks/use-realtime";

interface ContractorOpportunitiesClientProps {
  initialProfile: any | null;
  initialOpportunities: any[];
  initialBids: any[];
}

export function ContractorOpportunitiesClient({
  initialProfile,
  initialOpportunities,
  initialBids,
}: ContractorOpportunitiesClientProps) {
  const [profile, setProfile] = useState<any>(initialProfile);
  const [opportunities, setOpportunities] = useState<any[]>(initialOpportunities);
  const [myBids, setMyBids] = useState<any[]>(initialBids);

  useEffect(() => {
    setProfile(initialProfile);
  }, [initialProfile]);

  useEffect(() => {
    setOpportunities(initialOpportunities);
  }, [initialOpportunities]);

  useEffect(() => {
    setMyBids(initialBids);
  }, [initialBids]);

  const loadData = useCallback(async () => {
    try {
      const [profRes, oppsRes, bidsRes] = await Promise.all([
        getContractorProfile(),
        getContractorOpportunities(),
        getContractorBids(),
      ]);

      if (profRes.ok && profRes.data) {
        setProfile(profRes.data);
      }

      if (oppsRes.ok && oppsRes.data) {
        setOpportunities(oppsRes.data.opportunities || []);
        if (oppsRes.data.profile) {
          setProfile(oppsRes.data.profile);
        }
      }

      if (bidsRes.ok && bidsRes.data) {
        setMyBids(bidsRes.data);
      }
    } catch {
      // Ignore transient errors during background reconciliation
    }
  }, []);

  // Realtime subscription
  useRealtime({
    table: "grievances",
    onReconcile: loadData,
  });

  const isApproved = profile?.status === "approved";

  if (!isApproved) {
    return (
      <div className="max-w-xl mx-auto py-12 text-center space-y-4">
        <div className="h-16 w-16 rounded-full bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto shadow-sm">
          <Lock className="h-8 w-8" />
        </div>
        <h1 className="text-2xl font-bold text-slate-900">
          Opportunities Feed Locked
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed max-w-md mx-auto">
          Municipal regulations require contractor license and trade verification before browsing civic opportunities or submitting bids.
        </p>

        <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 max-w-sm mx-auto text-left space-y-1">
          <div>Current Verification Status:</div>
          <div className="font-bold text-amber-800 text-sm capitalize">
            {profile?.status || "No Profile Submitted"}
          </div>
        </div>

        <div className="pt-2">
          <Link href="/dashboard/contractor/onboarding">
            <Button size="lg" className="font-bold gap-2 shadow-sm">
              <span>Go to Contractor Credentials</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const tradeName = profile.categories?.name || profile.trade_category_name || "Trade Specialization";

  return (
    <div className="space-y-6 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Matching Work Opportunities
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Triaged grievances filtered to your certified trade (
            <strong className="text-slate-900">{tradeName}</strong>) and {profile.preferred_zones?.length || 0} service zones.
          </p>
        </div>

        <span className="text-xs font-mono font-bold bg-white border border-slate-200 px-3 py-1.5 rounded-md self-start sm:self-auto shadow-2xs shrink-0">
          {opportunities.length} jobs available
        </span>
      </div>

      {/* Grid */}
      {opportunities.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No matching opportunities right now"
          description={`There are currently no triaged complaints in "${tradeName}" across your preferred zones. New opportunities appear in real time as municipal officers complete queue triage.`}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {opportunities.map((g) => {
            const hasBid = myBids.some(
              (b) => b.grievance_id === g.id || b.grievanceId === g.id
            );
            const catName = g.categories?.name || g.category_name || "Civic Defect";

            return (
              <Card
                key={g.id}
                className="border-slate-200 shadow-sm flex flex-col justify-between hover:border-primary/50 hover:shadow-elevation-1 transition-all"
              >
                <CardHeader className="p-5 pb-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <StatusBadge status={g.status} size="sm" />
                    <SlaCountdown createdAt={g.created_at} priority={g.priority} />
                  </div>

                  <div className="min-w-0">
                    <CardTitle className="text-base font-bold text-slate-900">
                      {catName}
                    </CardTitle>
                    <div className="flex items-center gap-x-2 gap-y-1 text-xs text-slate-500 font-medium mt-1 flex-wrap">
                      <span className="flex items-center gap-1 text-slate-700">
                        <MapPin className="h-3 w-3 text-primary shrink-0" />
                        <span>{g.zone}</span>
                      </span>
                      <span>·</span>
                      <span>{formatRelativeTime(g.created_at)}</span>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="p-5 pt-0 space-y-3">
                  <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                    {g.description}
                  </p>

                  <div className="flex items-center gap-2 flex-wrap">
                    <PriorityChip priority={g.priority} />
                    <span className="text-[11px] font-mono text-slate-400">
                      {g.photos_url?.length || 0} photos
                    </span>
                  </div>

                  {hasBid && (
                    <div className="p-2 rounded bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800 flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>You have submitted a bid on this job</span>
                    </div>
                  )}
                </CardContent>

                <CardFooter className="p-5 pt-0 border-t border-slate-100 mt-2">
                  <Link href={`/dashboard/contractor/opportunities/${g.id}`} className="w-full">
                    <Button
                      variant={hasBid ? "outline" : "primary"}
                      size="sm"
                      className="w-full font-bold text-xs gap-1 shadow-2xs"
                    >
                      <span>{hasBid ? "View Submitted Bid" : "Inspect & Submit Bid"}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
