"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/grievances/status-badge";
import { SlaCountdown } from "@/components/sla/sla-countdown";
import {
  HardHat,
  Briefcase,
  Clock,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
  XCircle,
  MapPin,
} from "lucide-react";
import { formatRelativeTime } from "@/lib/utils";
import { getContractorDashboardData } from "@/actions/contractors";
import { useRealtime } from "@/hooks/use-realtime";
import { useContractorInitialData } from "./initial-data-context";

export default function ContractorOverviewPage() {
  const { initialDashboardData } = useContractorInitialData();
  const [dashboardData, setDashboardData] = useState<any>(initialDashboardData);

  useEffect(() => {
    setDashboardData(initialDashboardData);
  }, [initialDashboardData]);

  const loadData = useCallback(async () => {
    try {
      const res = await getContractorDashboardData();
      if (res.ok && res.data) {
        setDashboardData(res.data);
      }
    } catch {
      // Ignore transient network errors during background reconciliation
    }
  }, []);

  // Realtime updates (active only with a Supabase session)
  useRealtime({
    table: "contractor_bids",
    onReconcile: loadData,
  });

  useRealtime({
    table: "grievances",
    onReconcile: loadData,
  });

  const profile = dashboardData?.profile || null;
  const workOrders = dashboardData?.recentWorkOrders || [];
  const kpis = {
    activeWorkOrders: dashboardData?.activeWorkOrdersCount || 0,
    submittedBids: dashboardData?.openBidsCount || 0,
    awardedBids: dashboardData?.awardedBidsCount || 0,
  };

  const isNotOnboarded = !profile;
  const isPending = profile?.status === "pending";
  const isRejected = profile?.status === "rejected";
  const isApproved = profile?.status === "approved";

  return (
    <div className="space-y-6 min-w-0">
      {/* Header */}
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          Contractor Operations Hub
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          {profile?.business_name ? (
            <>
              Logged in as <strong className="text-slate-900">{profile.business_name}</strong>.
            </>
          ) : (
            <>
              Welcome to your contractor operations portal. Complete onboarding to activate your profile.
            </>
          )}
        </p>
      </div>

      {/* Onboarding Not Started Banner */}
      {isNotOnboarded && (
        <div className="p-5 rounded-lg border border-sky-300 bg-sky-50/80 shadow-2xs space-y-2">
          <div className="flex items-center gap-2 text-sky-900 font-bold text-sm">
            <HardHat className="h-5 w-5 text-sky-600 shrink-0" />
            <span>Contractor Onboarding Incomplete</span>
          </div>
          <p className="text-xs text-sky-800 leading-relaxed">
            Complete your contractor onboarding to apply for verification. Business name, trade specialization, municipal license number, and preferred service zones are required before you can access work opportunities and submit bids.
          </p>
          <div className="pt-1">
            <Link href="/dashboard/contractor/onboarding">
              <Button size="sm" className="font-semibold text-xs gap-1.5 shadow-sm">
                <span>Complete Contractor Onboarding</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      )}

      {/* Persistent Verification Banner */}
      {isPending && (
        <div className="p-5 rounded-lg border border-amber-300 bg-amber-50/80 shadow-2xs space-y-2">
          <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
            <Clock className="h-5 w-5 text-amber-600 shrink-0" />
            <span>Profile Verification Pending</span>
          </div>
          <p className="text-xs text-amber-800 leading-relaxed">
            Your contractor application is awaiting verification by municipal administration. Opportunity feeds and competitive bidding are locked until your profile is approved.
          </p>
          <div className="pt-1">
            <Link href="/dashboard/contractor/onboarding">
              <Button variant="outline" size="sm" className="bg-white border-amber-300 text-amber-900 font-semibold text-xs">
                Review Submitted Application
              </Button>
            </Link>
          </div>
        </div>
      )}

      {isRejected && (
        <div className="p-5 rounded-lg border border-rose-300 bg-rose-50/80 shadow-2xs space-y-2">
          <div className="flex items-center gap-2 text-rose-900 font-bold text-sm">
            <XCircle className="h-5 w-5 text-destructive shrink-0" />
            <span>Profile Verification Rejected</span>
          </div>
          <p className="text-xs text-rose-800 leading-relaxed">
            <strong>Mandatory Reason from Municipal Admin:</strong> {profile?.rejection_reason || "Invalid documentation."}
          </p>
          <div className="pt-1">
            <Link href="/dashboard/contractor/onboarding">
              <Button size="sm" variant="destructive" className="font-semibold text-xs gap-1.5">
                <span>Edit Profile & Resubmit Verification</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      )}

      {isApproved && (
        <div className="p-4 rounded-lg border border-emerald-200 bg-emerald-50/70 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5 flex-wrap">
                <span>Verified & Approved Contractor</span>
                <span className="text-[10px] font-mono bg-white px-2 py-0.5 rounded border border-emerald-300 break-all">
                  {profile?.license_number}
                </span>
              </div>
              <div className="text-xs text-slate-600 mt-0.5">
                Trade: <strong>{profile?.categories?.name || profile?.trade_category_name || "Civil Works"}</strong> · Service Coverage: {profile?.preferred_zones?.length || 0} Zones
              </div>
            </div>
          </div>

          <Link href="/dashboard/contractor/opportunities" className="shrink-0">
            <Button size="sm" className="font-bold text-xs gap-1.5 shadow-sm w-full sm:w-auto">
              <span>View Matching Work</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border-l-4 border-l-indigo-600 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Active Work Orders
              </div>
              <div className="text-3xl font-extrabold text-slate-900 font-mono mt-1">
                {kpis.activeWorkOrders}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Assigned or In Progress</div>
            </div>
            <div className="h-12 w-12 rounded-full bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
              <Briefcase className="h-6 w-6" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-slate-400 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Active Submitted Bids
              </div>
              <div className="text-3xl font-extrabold text-slate-900 font-mono mt-1">
                {kpis.submittedBids}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Under Staff Evaluation</div>
            </div>
            <div className="h-12 w-12 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <Clock className="h-6 w-6" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-emerald-500 shadow-sm">
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Awarded Contracts
              </div>
              <div className="text-3xl font-extrabold text-emerald-700 font-mono mt-1">
                {kpis.awardedBids}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Successful Bid Wins</div>
            </div>
            <div className="h-12 w-12 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-6 w-6" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Active Work Orders Shortlist */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Briefcase className="h-5 w-5 text-indigo-600 shrink-0" />
            <span>Active Work Orders Requiring Execution</span>
          </h2>
          {workOrders.length > 0 && (
            <Link
              href="/dashboard/contractor/work-orders"
              className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
            >
              <span>All Work Orders</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>

        {workOrders.length === 0 ? (
          <div className="p-8 rounded-lg border border-dashed border-slate-300 bg-white text-center space-y-2">
            <HardHat className="h-10 w-10 text-slate-300 mx-auto" />
            <h3 className="font-bold text-slate-800 text-base">No active work orders assigned</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Check the matching opportunities feed to bid on triaged civic grievances in your trade and preferred zones.
            </p>
            {isApproved && (
              <div className="pt-2">
                <Link href="/dashboard/contractor/opportunities">
                  <Button variant="outline" size="sm" className="font-semibold text-xs">
                    Browse Matching Opportunities
                  </Button>
                </Link>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {workOrders.map((wo: any) => (
              <div
                key={wo.id}
                className="p-5 rounded-lg border border-slate-200 bg-white shadow-2xs hover:border-primary/50 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-slate-900">
                      {wo.categories?.name || wo.category_name || "Civic Defect"}
                    </span>
                    <StatusBadge status={wo.status} size="sm" />
                    <SlaCountdown createdAt={wo.created_at} priority={wo.priority} />
                    <span className="font-mono text-xs text-slate-400 break-all">#{wo.id}</span>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-700 line-clamp-1">
                    {wo.description}
                  </p>

                  <div className="flex items-center gap-x-3 gap-y-1 text-xs text-slate-500 flex-wrap">
                    <span className="flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span>{wo.zone}</span>
                    </span>
                    <span>·</span>
                    <span>Assigned {formatRelativeTime(wo.updated_at || wo.created_at)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <Link href={`/dashboard/contractor/work-orders/${wo.id}`}>
                    <Button
                      variant={wo.status === "assigned" ? "primary" : "secondary"}
                      size="sm"
                      className="font-bold text-xs gap-1"
                    >
                      <span>{wo.status === "assigned" ? "Start Work" : "Submit Fix Proof"}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
