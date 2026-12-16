"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { getCurrentUser, signOut as serverSignOut } from "@/actions/auth";
import { UserRole } from "@/types/domain";
import {
  Building2,
  LayoutDashboard,
  FileText,
  PlusCircle,
  User,
  ListFilter,
  HardHat,
  Briefcase,
  Clock,
  CheckCircle2,
  ShieldCheck,
  Users,
  Eye,
  LogOut,
  Menu,
  X,
  Radio,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
}

export interface AppShellUser {
  id: string;
  name: string;
  email: string;
  role: string;
  confirmed_at?: string | null;
  created_at?: string;
}

export function AppShell({
  children,
  initialUser,
}: {
  children: React.ReactNode;
  initialUser?: AppShellUser | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [liveUser, setLiveUser] = useState<AppShellUser | null>(initialUser ?? null);

  useEffect(() => {
    if (initialUser !== undefined) {
      setLiveUser(initialUser);
    }
  }, [initialUser]);

  useEffect(() => {
    if (initialUser !== undefined) return;
    let active = true;
    getCurrentUser()
      .then((res) => {
        if (active && res.ok && res.data) {
          setLiveUser(res.data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialUser]);

  // Safely infer initial shell role from the active route pathname
  const initialRole: UserRole = pathname.startsWith("/admin")
    ? "admin"
    : pathname.startsWith("/dashboard/contractor")
    ? "contractor"
    : pathname.startsWith("/dashboard/staff")
    ? "staff"
    : "citizen";

  const activeUser = liveUser
    ? {
        id: liveUser.id,
        name: liveUser.name,
        email: liveUser.email,
        role: liveUser.role as UserRole,
      }
    : {
        id: "",
        name: "",
        email: "",
        role: initialRole,
      };

  // Enforce role-scoped boundary ONLY after live session resolution
  useEffect(() => {
    if (!liveUser) return;
    const roleStr = liveUser.role as string;
    const ownDashboard = roleStr === "admin" ? "/admin" : `/dashboard/${roleStr}`;
    if (pathname.startsWith("/admin") && roleStr !== "admin") {
      router.replace(ownDashboard);
    } else if (pathname.startsWith("/dashboard/citizen") && roleStr !== "citizen") {
      router.replace(ownDashboard);
    } else if (pathname.startsWith("/dashboard/staff") && roleStr !== "staff") {
      router.replace(ownDashboard);
    } else if (pathname.startsWith("/dashboard/contractor") && roleStr !== "contractor") {
      router.replace(ownDashboard);
    }
  }, [pathname, liveUser, router]);

  // Define role-scoped navigation routes
  const navMap: Record<UserRole, NavItem[]> = {
    citizen: [
      { label: "Overview", href: "/dashboard/citizen", icon: LayoutDashboard },
      { label: "My Grievances", href: "/dashboard/citizen/grievances", icon: FileText },
      { label: "File Grievance", href: "/dashboard/citizen/grievances/new", icon: PlusCircle },
      { label: "Profile", href: "/dashboard/citizen/profile", icon: User },
    ],
    staff: [
      { label: "Operations", href: "/dashboard/staff", icon: LayoutDashboard },
      { label: "Triage Queue", href: "/dashboard/staff/queue", icon: ListFilter },
      { label: "Contractors", href: "/dashboard/staff/contractors", icon: HardHat },
      { label: "Staff Profile", href: "/dashboard/staff/profile", icon: User },
    ],
    contractor: [
      { label: "Overview", href: "/dashboard/contractor", icon: LayoutDashboard },
      { label: "Onboarding", href: "/dashboard/contractor/onboarding", icon: HardHat },
      { label: "Opportunities", href: "/dashboard/contractor/opportunities", icon: Briefcase },
      { label: "My Bids", href: "/dashboard/contractor/bids", icon: Clock },
      { label: "Work Orders", href: "/dashboard/contractor/work-orders", icon: CheckCircle2 },
      { label: "Profile", href: "/dashboard/contractor/profile", icon: User },
    ],
    admin: [
      { label: "System Health", href: "/admin", icon: LayoutDashboard },
      { label: "Verifications", href: "/admin/contractors", icon: ShieldCheck },
      { label: "Staff & Access Management", href: "/admin/users", icon: Users },
      { label: "Grievances", href: "/admin/grievances", icon: Eye },
      { label: "Admin Profile", href: "/admin/profile", icon: User },
    ],
  };

  const navItems = navMap[activeUser.role] || navMap.citizen;

  const roleDisplayLabels: Record<UserRole, string> = {
    citizen: "Citizen Portal",
    staff: "Municipal Operations",
    contractor: "Contractor Hub",
    admin: "Admin Center",
  };

  const handleSignOut = async () => {
    try {
      await serverSignOut();
    } catch {
      router.push("/login");
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-foreground overflow-x-clip">
      {/* Skip Link for accessibility */}
      <a
        href="#main-authenticated-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 z-50 px-4 py-2 bg-primary text-white font-semibold rounded-md shadow-lg"
      >
        Skip to main content
      </a>

      {/* Top Application Bar */}
      <header className="sticky top-0 z-40 h-16 border-b border-border bg-white px-4 sm:px-6 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          {/* Mobile Menu Button */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-2 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100 min-h-[44px] min-w-[44px] flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-ring"
            aria-label="Toggle navigation drawer"
          >
            {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>

          {/* Logo & Portal Label */}
          <Link
            href={activeUser.role === "admin" ? "/admin" : `/dashboard/${activeUser.role}`}
            className="flex items-center gap-2.5"
          >
            <div className="h-9 w-9 rounded-md bg-primary flex items-center justify-center text-white shadow-sm">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold text-slate-900 leading-none block">
                NagarSaathi
              </span>
              <span className="text-[11px] font-semibold text-primary block mt-0.5">
                {roleDisplayLabels[activeUser.role]}
              </span>
            </div>
          </Link>
        </div>

        {/* Top Bar Right: Connection Indicator & User Menu */}
        <div className="flex items-center gap-4">
          {/* Connection Indicator (components.md §2) */}
          <div
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 select-none"
            title="Realtime PostgreSQL change feed connected"
          >
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="hidden sm:inline">Live Sync</span>
          </div>

          {/* User profile dropdown snippet */}
          <div className="flex items-center gap-2 border-l border-slate-200 pl-3 sm:pl-4">
            <div className="text-right hidden sm:block">
              {activeUser.name ? (
                <span className="text-xs font-bold text-slate-800 block leading-tight">
                  {activeUser.name}
                </span>
              ) : (
                <span
                  className="h-3.5 w-20 bg-slate-200 rounded block animate-pulse mb-0.5"
                  aria-hidden="true"
                />
              )}
              <span className="text-[11px] text-slate-500 block capitalize">
                {activeUser.role}
              </span>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="p-2 rounded-md text-slate-500 hover:text-destructive hover:bg-rose-50 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
              title="Sign Out"
              aria-label="Sign out"
            >
              <LogOut className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Body with Desktop Sidebar + Main Content */}
      <div className="flex-1 flex max-w-7xl w-full mx-auto">
        {/* Desktop 240px Fixed Sidebar */}
        <aside className="hidden lg:block w-60 shrink-0 border-r border-border bg-white p-4 space-y-6">
          <div>
            <div className="px-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
              Menu Navigation
            </div>
            <nav aria-label="Primary sidebar navigation" className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "flex items-center gap-3 px-3.5 py-2.5 rounded-md text-sm font-medium transition-colors min-h-[44px]",
                      isActive
                        ? "bg-teal-50 text-teal-800 border-l-[3px] border-primary font-semibold"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    )}
                  >
                    <Icon className={cn("h-4 w-4", isActive ? "text-primary" : "text-slate-500")} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Role summary card */}
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5">
            <div className="text-slate-500 font-semibold uppercase text-[10px] tracking-wide">
              Active Session
            </div>
            {activeUser.name ? (
              <div className="font-bold text-slate-900 truncate">{activeUser.name}</div>
            ) : (
              <div className="h-4 w-24 bg-slate-200 rounded animate-pulse" aria-hidden="true" />
            )}
            {activeUser.email ? (
              <div className="text-slate-500 truncate">{activeUser.email}</div>
            ) : null}
          </div>
        </aside>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end">
            <div
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative bg-white border-t border-slate-200 p-5 rounded-t-2xl space-y-4 shadow-elevation-3">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <span className="font-bold text-slate-900 text-base">Navigation Menu</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1 rounded-md text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav aria-label="Mobile navigation menu" className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={cn(
                        "flex items-center gap-3 px-3.5 py-3 rounded-md text-base font-medium transition-colors min-h-[48px]",
                        isActive
                          ? "bg-teal-50 text-teal-800 font-bold border-l-4 border-primary"
                          : "text-slate-700 hover:bg-slate-100"
                      )}
                    >
                      <Icon className={cn("h-5 w-5", isActive ? "text-primary" : "text-slate-500")} />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            </div>
          </div>
        )}

        {/* Dynamic Route Content */}
        <main
          id="main-authenticated-content"
          className="flex-1 p-4 sm:p-6 lg:p-8 overflow-x-hidden min-w-0"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
