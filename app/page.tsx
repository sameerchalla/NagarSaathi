"use client";

import React from "react";
import Link from "next/link";
import { PublicShell } from "@/components/layout/public-shell";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import {
  FileText,
  ClipboardCheck,
  UserCheck,
  Hammer,
  CheckCircle2,
  ArrowRight,
  Shield,
  Clock,
  Sparkles,
  Users,
  HardHat,
  Building2,
} from "lucide-react";

export default function LandingPage() {
  const steps = [
    {
      num: "01",
      title: "Citizen Reports",
      desc: "Citizen submits photos, category, and municipal zone in under 3 minutes.",
      icon: FileText,
      color: "bg-slate-100 text-slate-800 border-slate-300",
    },
    {
      num: "02",
      title: "Municipal Triage",
      desc: "Staff reviews severity, sets priority, and opens ticket for competitive contractor bids.",
      icon: ClipboardCheck,
      color: "bg-amber-100 text-amber-800 border-amber-300",
    },
    {
      num: "03",
      title: "Contractor Award",
      desc: "Top 5 trade-and-zone matching contractors bid. Staff awards work order atomically.",
      icon: UserCheck,
      color: "bg-blue-100 text-blue-800 border-blue-300",
    },
    {
      num: "04",
      title: "Field Execution",
      desc: "Contractor marks work in progress and mobilizes on-site equipment and materials.",
      icon: Hammer,
      color: "bg-indigo-100 text-indigo-800 border-indigo-300",
    },
    {
      num: "05",
      title: "Verified Resolution",
      desc: "Contractor uploads before-and-after photographic evidence and closing audit notes.",
      icon: CheckCircle2,
      color: "bg-emerald-100 text-emerald-800 border-emerald-300",
    },
  ];

  const roles = [
    {
      title: "Citizens",
      role: "citizen",
      desc: "File complaints with photographic proof, track live progression through a 5-state timeline, and view verified before-and-after resolution evidence.",
      icon: Users,
      action: "Citizen Portal",
      link: "/dashboard/citizen",
    },
    {
      title: "Municipal Staff",
      role: "staff",
      desc: "Manage high-volume queues, filter by zone and SLA urgency, auto-match trade contractors, and award bids in fewer than three clicks.",
      icon: Building2,
      action: "Operations Desk",
      link: "/dashboard/staff",
    },
    {
      title: "Contractors",
      role: "contractor",
      desc: "Get verified by municipal admins, browse matching opportunities in your trade and service zones, submit bids, and document repairs with photos.",
      icon: HardHat,
      action: "Contractor Hub",
      link: "/dashboard/contractor",
    },
    {
      title: "Municipal Admin",
      role: "admin",
      desc: "Verify contractor credentials, monitor 72-hour SLA compliance, track resolution metrics, and maintain complete audit traceability.",
      icon: Shield,
      action: "Admin Center",
      link: "/admin",
    },
  ];

  return (
    <PublicShell>
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-teal-50/60 to-white py-16 sm:py-24 border-b border-slate-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-100/80 text-teal-800 text-xs font-semibold uppercase tracking-wider border border-teal-200">
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            <span>Digital Civic Redressal & Dispatch Platform</span>
          </div>

          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-900 max-w-4xl mx-auto leading-tight break-words">
            Accountable Civic Grievance Resolution for Modern Municipalities
          </h1>

          <p className="text-base sm:text-xl text-slate-600 max-w-2xl mx-auto leading-relaxed">
            NagarSaathi connects citizens, municipal triage officers, and verified trade contractors on a transparent 5-state lifecycle with photographic proof and strict SLA accountability.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4 pt-4">
                <Button asChild size="lg" className="gap-2 shadow-md">
                  <Link href="/register">
                    <span>Get Started · Register</span>
                    <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link href="/login">
              Sign In to Portal
            </Link>
          </Button>
          </div >

    {/* Key Metric Highlights */ }
    < div className = "pt-10 grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 max-w-3xl mx-auto text-left" >
            <div className="p-3 sm:p-4 rounded-lg bg-white border border-slate-200 shadow-sm min-w-0">
              <div className="text-lg sm:text-2xl font-bold text-slate-900 font-mono break-words">&lt; 3 mins</div>
              <div className="text-xs text-slate-500 font-medium mt-1">Average Filing Duration</div>
            </div>
            <div className="p-3 sm:p-4 rounded-lg bg-white border border-slate-200 shadow-sm min-w-0">
              <div className="text-lg sm:text-2xl font-bold text-primary font-mono break-words">&lt; 72 hours</div>
              <div className="text-xs text-slate-500 font-medium mt-1">Target Resolution Clock</div>
            </div>
            <div className="p-3 sm:p-4 rounded-lg bg-white border border-slate-200 shadow-sm min-w-0">
              <div className="text-lg sm:text-2xl font-bold text-emerald-700 font-mono break-words">100% Verified</div>
              <div className="text-xs text-slate-500 font-medium mt-1">Before & After Photo Proof</div>
            </div>
            <div className="p-3 sm:p-4 rounded-lg bg-white border border-slate-200 shadow-sm min-w-0">
              <div className="text-lg sm:text-2xl font-bold text-slate-900 font-mono break-words">5 States</div>
              <div className="text-xs text-slate-500 font-medium mt-1">Auditable Lifecycle</div>
            </div>
          </div >
        </div >
      </section >

    {/* 5-State Lifecycle Pipeline Explanation */ }
    < section className = "py-16 bg-slate-50/70 border-b border-slate-200" >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            The Five-State Canonical Lifecycle
          </h2>
          <p className="text-sm sm:text-base text-slate-600">
            No tickets vanish into black-box queues. Every grievance visibly advances along an immutable, forward-only pipeline.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          {steps.map((s, idx) => {
            const Icon = s.icon;
            return (
              <div
                key={s.num}
                className="p-5 rounded-lg border border-slate-200 bg-white shadow-sm space-y-3 relative flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-bold text-slate-400">
                      {s.num}
                    </span>
                    <div className={`p-2 rounded-full border ${s.color}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                  </div>
                  <h3 className="font-bold text-slate-900 text-base leading-snug">
                    {s.title}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {s.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      </section >

    {/* Role Ecosystem Section */ }
    < section className = "py-16 bg-white" >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Four Tailored Experiences, One Unified Platform
          </h2>
          <p className="text-sm sm:text-base text-slate-600">
            Role-scoped views enforce data privacy while accelerating civic accountability.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {roles.map((r) => {
            const Icon = r.icon;
            return (
              <Card key={r.title} className="flex flex-col justify-between hover:shadow-elevation-2 transition-all">
                <CardHeader className="space-y-3">
                  <div className="h-10 w-10 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-primary">
                    <Icon className="h-5 w-5" />
                  </div>
                  <CardTitle className="text-lg">{r.title}</CardTitle>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {r.desc}
                  </p>
                </CardHeader>
                <CardContent className="pt-0">
                      <Button asChild variant="outline" size="sm" className="w-full gap-1.5 font-semibold text-xs">
                        <Link href={r.link}>
                          <span>Explore {r.action}</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
                  </CardContent>
      </Card>
              );
})}
          </div >
        </div >
      </section >
    </PublicShell >
  );
}
