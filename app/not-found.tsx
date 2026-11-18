"use client";

import React from "react";
import Link from "next/link";
import { PublicShell } from "@/components/layout/public-shell";
import { Button } from "@/components/ui/button";
import { FileQuestion, Home, ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <PublicShell>
      <div className="py-20 sm:py-32 px-4 flex items-center justify-center text-center">
        <div className="max-w-md space-y-6">
          <div className="mx-auto h-20 w-20 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-500">
            <FileQuestion className="h-10 w-10 text-primary" />
          </div>
          <div className="space-y-2">
            <span className="text-xs font-mono font-bold uppercase text-slate-400 tracking-wider">
              Error 404 · Resource Not Accessible
            </span>
            <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">
              Page or Ticket Not Found
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              The requested municipal page or grievance record could not be found or you may not have permission to view it.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <Button asChild variant="primary" className="gap-2">
                  <Link href="/">
                    <Home className="h-4 w-4" />
                    <span>Return to Home</span>
            </Link>
          </Button>
          <Button asChild variant="outline" className="gap-2">
            <Link href="/login">
              <ArrowLeft className="h-4 w-4" />
              <span>Sign In to Portal</span>
      </Link>
    </Button>
          </div >
        </div >
      </div >
    </PublicShell >
  );
}
