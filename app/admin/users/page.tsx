"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { Users, Search, CheckCircle2, Clock, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { formatAbsoluteDateTime } from "@/lib/utils";
import { getAdminUsers } from "@/actions/admin";

export default function AdminUsersPage() {
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const pageSize = 25;

  const loadData = useCallback(async () => {
    try {
      const res = await getAdminUsers({
        search: search.trim() || undefined,
        page: currentPage,
        pageSize,
      });

      if (res.ok && res.data && res.data.users) {
        setUsersList(res.data.users);
        setTotalCount(res.data.total);
      } else {
        setUsersList([]);
        setTotalCount(0);
      }
    } catch {
      setUsersList([]);
      setTotalCount(0);
    } finally {
      setLoading(false);
    }
  }, [currentPage, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totalPages = Math.ceil(totalCount / pageSize) || 1;

  const roleBadges: Record<string, string> = {
    citizen: "bg-slate-100 text-slate-800 border-slate-300",
    staff: "bg-teal-100 text-teal-800 border-teal-300",
    contractor: "bg-indigo-100 text-indigo-800 border-indigo-300",
    admin: "bg-rose-100 text-rose-800 border-rose-300",
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            User Account Management
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Search and inspect registered citizens, municipal staff, contractors, and platform administrators.
          </p>
        </div>

        <span className="text-xs font-mono font-bold bg-white border border-slate-200 px-3 py-1.5 rounded-md shadow-2xs self-start sm:self-auto">
          {totalCount} total users
        </span>
      </div>

      {/* Search Input */}
      <div className="max-w-md relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <Input
          type="text"
          placeholder="Search by name, email, or role..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setCurrentPage(1);
          }}
          className="pl-9 text-sm"
        />
      </div>

      {loading ? (
        <div className="py-24 flex flex-col items-center justify-center space-y-3">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-xs text-slate-500">Loading user accounts...</p>
        </div>
      ) : usersList.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No users match your search"
          description="Try adjusting your query or clearing the search field."
          actionLabel="Clear Search"
          onAction={() => setSearch("")}
        />
      ) : (
        <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-3.5 px-4">User Details</th>
                  <th className="py-3.5 px-4">Role</th>
                  <th className="py-3.5 px-4">Email Verification</th>
                  <th className="py-3.5 px-4">Registration Date</th>
                  <th className="py-3.5 px-4 text-right">User ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usersList.map((user) => (
                  <tr key={user.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{user.name}</div>
                      <div className="text-xs text-slate-500 font-mono mt-0.5">
                        {user.email}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider border ${
                          roleBadges[user.role] || roleBadges.citizen
                        }`}
                      >
                        {user.role}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                      {user.confirmed_at || user.email_confirmed_at ? (
                        <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Confirmed</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                          <Clock className="h-3.5 w-3.5" />
                          <span>Pending Verification</span>
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                      {formatAbsoluteDateTime(user.created_at)}
                    </td>

                    <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-400 whitespace-nowrap">
                      {user.id}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
            <span>
              Showing {Math.min(totalCount, (currentPage - 1) * pageSize + 1)} to{" "}
              {Math.min(totalCount, currentPage * pageSize)} of {totalCount} users
            </span>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="h-8 w-8 p-0"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="font-bold text-slate-900">
                {currentPage} / {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="h-8 w-8 p-0"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
