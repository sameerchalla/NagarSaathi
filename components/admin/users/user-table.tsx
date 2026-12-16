"use client";

import React from "react";
import { Button } from "@/components/ui/button";
import {
  Shield,
  UserCheck,
  CheckCircle2,
  Clock,
  AlertCircle,
  KeyRound,
  RotateCcw,
  Eye,
  MapPin,
} from "lucide-react";
import { formatAbsoluteDateTime } from "@/lib/utils";

export interface UserTableProps {
  users: any[];
  onSelectUser: (user: any) => void;
  onSuspendUser: (user: any) => void;
  onReactivateUser: (user: any) => void;
  onResetPassword: (user: any) => void;
}

export function UserTable({
  users,
  onSelectUser,
  onSuspendUser,
  onReactivateUser,
  onResetPassword,
}: UserTableProps) {
  const renderRoleBadge = (role: string) => {
    switch (role) {
      case "admin":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider bg-indigo-100 text-indigo-800 border border-indigo-300">
            <Shield className="h-3 w-3" />
            <span>Administrator</span>
          </span>
        );
      case "staff":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider bg-teal-100 text-teal-800 border border-teal-300">
            <UserCheck className="h-3 w-3" />
            <span>Staff Officer</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider bg-slate-100 text-slate-800 border border-slate-300">
            {role}
          </span>
        );
    }
  };

  const renderStatusBadge = (user: any) => {
    if (user.status === "suspended") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider bg-rose-100 text-rose-800 border border-rose-300">
          <AlertCircle className="h-3.5 w-3.5 text-rose-600" />
          <span>Suspended</span>
        </span>
      );
    }

    if (user.status === "pending_first_login" || user.must_change_password) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-300">
          <Clock className="h-3.5 w-3.5 text-amber-600" />
          <span>Pending First Login</span>
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
        <span>Active</span>
      </span>
    );
  };

  const renderJurisdiction = (user: any) => {
    if (user.role === "admin") {
      return (
        <span className="text-xs text-slate-500 font-medium">
          Global Jurisdiction
        </span>
      );
    }

    if (!user.zones || user.zones.length === 0) {
      return (
        <span className="text-xs text-slate-400 italic">
          Unassigned
        </span>
      );
    }

    return (
      <div className="flex flex-wrap gap-1 max-w-xs">
        {user.zones.map((zone: string) => (
          <span
            key={zone}
            className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-teal-50 text-teal-800 border border-teal-200"
          >
            {zone}
          </span>
        ))}
      </div>
    );
  };

  return (
    <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
      {/* Desktop Table View (>= 768px) */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="py-3.5 px-4">Staff Member</th>
              <th className="py-3.5 px-4">Role</th>
              <th className="py-3.5 px-4">Account Status</th>
              <th className="py-3.5 px-4">Jurisdiction</th>
              <th className="py-3.5 px-4">Provisioned</th>
              <th className="py-3.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((user) => {
              const isSuspended = user.status === "suspended";
              return (
                <tr
                  key={user.id}
                  onClick={() => onSelectUser(user)}
                  className="hover:bg-slate-50/80 transition-colors cursor-pointer group"
                >
                  <td className="py-3.5 px-4">
                    <div className="font-bold text-slate-900 group-hover:text-primary transition-colors">
                      {user.name}
                    </div>
                    <div className="text-xs text-slate-500 font-mono mt-0.5">
                      {user.email}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 whitespace-nowrap">
                    {renderRoleBadge(user.role)}
                  </td>

                  <td className="py-3.5 px-4 whitespace-nowrap">
                    {renderStatusBadge(user)}
                  </td>

                  <td className="py-3.5 px-4">
                    {renderJurisdiction(user)}
                  </td>

                  <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                    {user.created_at ? formatAbsoluteDateTime(user.created_at) : "—"}
                  </td>

                  <td
                    className="py-3.5 px-4 text-right whitespace-nowrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => onSelectUser(user)}
                        className="h-8 px-2 text-xs text-slate-600 hover:text-slate-900"
                        title="View Account Details"
                      >
                        <Eye className="h-3.5 w-3.5 mr-1" />
                        Details
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => onResetPassword(user)}
                        disabled={isSuspended}
                        className="h-8 px-2 text-xs text-slate-600 hover:text-slate-900 disabled:opacity-40"
                        title={
                          isSuspended
                            ? "Reactivate before resetting password"
                            : "Issue new temporary password"
                        }
                      >
                        <KeyRound className="h-3.5 w-3.5 mr-1" />
                        Reset
                      </Button>

                      {isSuspended ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => onReactivateUser(user)}
                          className="h-8 px-2 text-xs text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800"
                          title="Reactivate Account"
                        >
                          <RotateCcw className="h-3.5 w-3.5 mr-1" />
                          Reactivate
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => onSuspendUser(user)}
                          className="h-8 px-2 text-xs text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                          title="Suspend Account"
                        >
                          <AlertCircle className="h-3.5 w-3.5 mr-1" />
                          Suspend
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Card Reflow (< 768px) */}
      <div className="md:hidden divide-y divide-slate-100">
        {users.map((user) => {
          const isSuspended = user.status === "suspended";
          return (
            <div
              key={user.id}
              className="p-4 space-y-3 hover:bg-slate-50/60 transition-colors"
            >
              {/* Header: Name, Email & Badges */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <h3
                    onClick={() => onSelectUser(user)}
                    className="font-bold text-slate-900 text-base cursor-pointer hover:text-primary transition-colors break-words"
                  >
                    {user.name}
                  </h3>
                  <p className="text-xs text-slate-500 font-mono mt-0.5 break-all">
                    {user.email}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  {renderRoleBadge(user.role)}
                  {renderStatusBadge(user)}
                </div>
              </div>

              {/* Jurisdiction & Provisioned Date */}
              <div className="text-xs text-slate-600 space-y-1 pt-1 border-t border-slate-50">
                <div className="flex items-start gap-1.5 min-w-0">
                  <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span className="font-semibold text-slate-700 shrink-0">Jurisdiction:</span>
                  <div className="min-w-0 flex-1">{renderJurisdiction(user)}</div>
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap text-slate-400 text-[11px] pt-1">
                  <span>Provisioned: {user.created_at ? formatAbsoluteDateTime(user.created_at) : "—"}</span>
                  <span className="font-mono text-[10px] break-all">{user.id.slice(0, 8)}...</span>
                </div>
              </div>

              {/* Mobile Actions with touch-friendly min-h-[44px] */}
              <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onSelectUser(user)}
                  className="min-h-[44px] px-2 text-xs gap-1 justify-center"
                >
                  <Eye className="h-3.5 w-3.5 shrink-0" />
                  <span>Details</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onResetPassword(user)}
                  disabled={isSuspended}
                  className="min-h-[44px] px-2 text-xs gap-1 justify-center disabled:opacity-40"
                >
                  <KeyRound className="h-3.5 w-3.5 shrink-0" />
                  <span>Reset</span>
                </Button>

                {isSuspended ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => onReactivateUser(user)}
                    className="min-h-[44px] px-2 text-xs gap-1 justify-center bg-emerald-600 hover:bg-emerald-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                    <span>Reactivate</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={() => onSuspendUser(user)}
                    className="min-h-[44px] px-2 text-xs gap-1 justify-center"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>Suspend</span>
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
