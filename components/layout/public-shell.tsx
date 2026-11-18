"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Building2, ArrowRight } from "lucide-react";

function PublicAuthNav() {
  const searchParams = useSearchParams();
  const next = searchParams.get("next");
  const loginHref = next ? `/login?next=${encodeURIComponent(next)}` : "/login";
  const registerHref = next ? `/register?next=${encodeURIComponent(next)}` : "/register";

  return (
    <nav aria-label="Public header navigation" className="flex items-center gap-3">
      <Link
        href={loginHref}
        className="text-sm font-semibold text-slate-700 hover:text-slate-900 px-3.5 py-2 rounded-md hover:bg-slate-100 transition-colors"
      >
        Sign In
      </Link>
      <Link
        href={registerHref}
        className="inline-flex items-center gap-1.5 text-sm font-semibold bg-primary text-white hover:bg-primary-hover px-4 py-2 rounded-md transition-colors shadow-sm"
      >
        <span>Register</span>
        <ArrowRight className="h-4 w-4" />
      </Link>
    </nav>
  );
}

export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-white text-foreground">
      {/* Skip Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 z-50 px-4 py-2 bg-primary text-white font-semibold rounded-md shadow-lg"
      >
        Skip to main content
      </a>

      {/* Header */}
      <header className="border-b border-border bg-white sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="h-10 w-10 rounded-lg bg-primary flex items-center justify-center text-white shadow-sm transition-transform group-hover:scale-105">
              <Building2 className="h-6 w-6" />
            </div>
            <div>
              <span className="text-xl font-bold tracking-tight text-slate-900 block leading-tight">
                NagarSaathi
              </span>
              <span className="text-[11px] font-medium text-slate-500 block">
                Companion for Civic Change
              </span>
            </div>
          </Link>

          <Suspense
            fallback={
              <nav aria-label="Public header navigation" className="flex items-center gap-3">
                <Link
                  href="/login"
                  className="text-sm font-semibold text-slate-700 hover:text-slate-900 px-3.5 py-2 rounded-md hover:bg-slate-100 transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold bg-primary text-white hover:bg-primary-hover px-4 py-2 rounded-md transition-colors shadow-sm"
                >
                  <span>Register</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </nav>
            }
          >
            <PublicAuthNav />
          </Suspense>
        </div>
      </header>

      {/* Content */}
      <main id="main-content" className="flex-1">
        {children}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-slate-50 py-10 text-slate-600 text-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-primary" />
            <span className="font-semibold text-slate-800">NagarSaathi</span>
            <span className="text-slate-400">·</span>
            <span>Municipal Grievance Redressal & Contractor Dispatch Platform</span>
          </div>
          <div className="text-xs text-slate-500">
            Official Civic Redressal Platform · Secure Municipal Operations
          </div>
        </div>
      </footer>
    </div>
  );
}
