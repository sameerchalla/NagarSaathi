"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useNagarSaathiStore } from "@/lib/mock/store";
import { UserRole } from "@/types/domain";
import { User, ShieldCheck, HardHat, Building2, RotateCcw, Sparkles, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { switchDemoPersona } from "@/actions/auth";

export function DemoRoleSwitcher({
  isDemoEnabled,
}: {
  isDemoEnabled?: boolean;
} = {}) {
  const router = useRouter();
  const { currentUser, switchRole, resetDemoData } = useNagarSaathiStore();
  const [switchingRole, setSwitchingRole] = useState<string | null>(null);

  // Demo Mode is strictly development/preview only. Disabled in production environments.
  const demoEnabled =
    isDemoEnabled ??
    (process.env.NEXT_PUBLIC_ENABLE_DEMO_AUTH === "true" ||
      process.env.NEXT_PUBLIC_ENABLE_DEMO_MODE === "true");

  if (!demoEnabled) {
    return null;
  }

  const roles: { role: UserRole; label: string; icon: typeof User; name: string }[] = [
    {
      role: "citizen",
      label: "Citizen",
      icon: User,
      name: "Priya Sharma",
    },
    {
      role: "staff",
      label: "Staff",
      icon: Building2,
      name: "Ramesh Iyer",
    },
    {
      role: "contractor",
      label: "Contractor",
      icon: HardHat,
      name: "Suresh Patel",
    },
    {
      role: "admin",
      label: "Admin",
      icon: ShieldCheck,
      name: "Meera Krishnan",
    },
  ];

  const handleRoleChange = async (role: UserRole) => {
    try {
      setSwitchingRole(role);
      const res = await switchDemoPersona(role);
      if (res.ok) {
        switchRole(role);
        router.push(res.data.redirectUrl);
        router.refresh();
      }
    } catch (err) {
      console.error("Failed to switch demo persona:", err);
    } finally {
      setSwitchingRole(null);
    }
  };

  const handleReset = () => {
    if (confirm("Reset all prototype data to the initial seed state?")) {
      resetDemoData();
      router.refresh();
    }
  };

  return (
    <div className="bg-slate-900 text-white text-xs py-2 px-3 sm:px-6 border-b border-slate-800 sticky top-0 z-50 shadow-md">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
        {/* Prototype Indicator */}
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 px-2 py-0.5 rounded font-mono font-bold tracking-wider uppercase bg-teal-500/20 text-teal-300 border border-teal-500/30">
            <Sparkles className="h-3 w-3 text-teal-400" />
            Prototype Demo Mode
          </span>
          <span className="hidden md:inline text-slate-400 text-xs">
            Viewing as <strong className="text-white">{currentUser.name}</strong> ({currentUser.role.toUpperCase()})
          </span>
        </div>

        {/* Role Switcher Buttons */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-slate-400 text-[11px] font-semibold uppercase mr-1 hidden sm:inline">
            Switch Role:
          </span>
          {roles.map((r) => {
            const Icon = r.icon;
            const isActive = currentUser.role === r.role;
            const isPending = switchingRole === r.role;
            return (
              <button
                key={r.role}
                type="button"
                disabled={isPending}
                onClick={() => handleRoleChange(r.role)}
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold transition-all select-none min-h-[30px]",
                  isActive
                    ? "bg-primary text-white shadow-sm ring-1 ring-teal-400"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white"
                )}
                aria-pressed={isActive}
              >
                {isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Icon className="h-3.5 w-3.5" />
                )}
                <span>{r.label}</span>
              </button>
            );
          })}

          {/* Reset Demo Data Button */}
          <button
            type="button"
            onClick={handleReset}
            className="ml-2 inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-slate-800 text-slate-400 hover:text-rose-300 hover:bg-slate-700 transition-colors"
            title="Reset prototype state back to initial seeds"
          >
            <RotateCcw className="h-3 w-3" />
            <span className="hidden sm:inline">Reset Data</span>
          </button>
        </div>
      </div>
    </div>
  );
}
