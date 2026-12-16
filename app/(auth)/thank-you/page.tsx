"use client";

import React from "react";
import Link from "next/link";
import { PublicShell } from "@/components/layout/public-shell";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { CheckCircle2, ArrowRight, ShieldCheck } from "lucide-react";

export default function ThankYouPage() {
  return (
    <PublicShell>
      <div className="py-16 sm:py-24 px-4 flex items-center justify-center">
        <Card className="w-full max-w-md text-center shadow-elevation-2 border-slate-200">
          <CardHeader className="space-y-3 pb-4">
            <div className="mx-auto h-16 w-16 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <CardTitle as="h1" className="text-2xl font-bold text-slate-900">
              Registration Completed
            </CardTitle>
            <CardDescription className="text-sm text-slate-600">
              Your municipal account is ready. No email confirmation is required.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4 text-xs text-slate-600 text-left bg-slate-50 p-4 rounded-md mx-6 border border-slate-200">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>You can sign in directly with your email and password to access the portal.</span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>Contractors will be prompted to submit license credentials upon sign in.</span>
            </div>
            <div className="flex items-start gap-2 pt-1 border-t border-slate-200 text-[11px] text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
              <span>Notice: You do not need to verify your email address to log in.</span>
            </div>
          </CardContent>

          <CardFooter className="flex flex-col gap-3 pt-6">
            <Button asChild size="lg" className="w-full gap-2 font-bold">
              <Link href="/login">
                <span>Sign In to Your Account</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Link href="/login" className="text-xs text-slate-500 hover:text-slate-800 font-semibold">
              Return to Sign In
            </Link>
          </CardFooter>
        </Card>
      </div>
    </PublicShell>
  );
}
