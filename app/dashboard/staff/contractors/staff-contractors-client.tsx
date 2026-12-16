"use client";

import React, { useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { VerificationBadge } from "@/components/grievances/bid-status-badge";
import { Input } from "@/components/ui/input";
import { HardHat, Search, MapPin, Briefcase } from "lucide-react";

export interface StaffContractorItem {
  id: string;
  business_name: string;
  license_number: string;
  status: string;
  trade_category_name: string;
  preferred_zones: string[];
  active_work_orders_count: number;
}

export function StaffContractorsClient({
  initialContractors,
}: {
  initialContractors: StaffContractorItem[];
}) {
  const [contractorsList] = useState<StaffContractorItem[]>(initialContractors);
  const [search, setSearch] = useState("");

  const filtered = contractorsList.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      c.business_name?.toLowerCase().includes(q) ||
      c.license_number?.toLowerCase().includes(q) ||
      c.trade_category_name?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 min-w-0">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          Approved Contractor Directory
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Directory of verified trade contractors authorized for municipal dispatch.
        </p>
      </div>

      {/* Search Bar */}
      <div className="max-w-md relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <Input
          type="text"
          placeholder="Search by business name, license, trade..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9 text-sm"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="p-8 rounded-lg bg-slate-50 border border-dashed border-slate-200 text-center space-y-2">
          <HardHat className="h-8 w-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">No approved contractors found</p>
          <p className="text-xs text-slate-500">
            {search
              ? "No contractor records match your search criteria."
              : "No contractors are currently marked as approved."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((contractor) => (
            <Card
              key={contractor.id}
              className="border-slate-200 shadow-sm flex flex-col justify-between min-w-0"
            >
              <CardHeader className="p-5 pb-3 space-y-2 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="h-10 w-10 rounded-lg bg-teal-50 border border-teal-200 text-primary flex items-center justify-center shrink-0">
                    <HardHat className="h-5 w-5" />
                  </div>
                  <VerificationBadge status={contractor.status as any} />
                </div>

                <div className="min-w-0">
                  <CardTitle className="text-base font-bold text-slate-900 break-words">
                    {contractor.business_name}
                  </CardTitle>
                  <div className="text-xs text-slate-500 font-mono mt-0.5 break-all">
                    {contractor.license_number}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="p-5 pt-0 space-y-3 text-xs">
                <div className="flex items-center gap-1.5 text-slate-700 font-semibold">
                  <Briefcase className="h-3.5 w-3.5 text-primary shrink-0" />
                  <span>Trade: {contractor.trade_category_name || "General Works"}</span>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center gap-1 text-slate-500 font-medium">
                    <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>Coverage Zones ({contractor.preferred_zones?.length || 0}):</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {contractor.preferred_zones?.map((zone: string) => (
                      <span
                        key={zone}
                        className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium"
                      >
                        {zone}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-slate-500">
                  <span>Active Work Orders</span>
                  <span className="font-bold text-slate-900 font-mono text-sm">
                    {contractor.active_work_orders_count ?? 0}
                  </span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
