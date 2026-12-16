"use client";

import React, { useState, useEffect, useCallback, useTransition, useRef } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SkeletonTableRows } from "@/components/shared/skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import {
  Users,
  Search,
  UserCheck,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  Clock,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { getManagedUsers, reactivateAccount, resetTemporaryPassword } from "@/actions/admin-provisioning";
import { UserTable } from "@/components/admin/users/user-table";
import { ProvisionOfficerModal } from "@/components/admin/users/provision-officer-modal";
import { ProvisionAdminModal } from "@/components/admin/users/provision-admin-modal";
import { TempPasswordModal } from "@/components/admin/users/temp-password-modal";
import { UserSuspensionDialog } from "@/components/admin/users/user-suspension-dialog";
import { UserDetailDrawer } from "@/components/admin/users/user-detail-drawer";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useAdminUsersInitialData } from "./initial-data-context";

type TabType = "all" | "officer" | "admin" | "pending" | "suspended";

const INITIAL_QUERY_KEY = JSON.stringify({
  tab: "all" as TabType,
  search: "",
  page: 1,
});

export default function AdminUsersPage() {
  const initialData = useAdminUsersInitialData();

  const [activeTab, setActiveTab] = useState<TabType>("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 25;

  // Data fetching state initialized synchronously from SSR context (zero initial-mount POST)
  const [loading, setLoading] = useState(!initialData);
  const [hasError, setHasError] = useState(Boolean(initialData?.error));
  const [usersList, setUsersList] = useState<any[]>(initialData?.users || []);
  const [totalCount, setTotalCount] = useState(initialData?.totalCount || 0);
  const [, startTransition] = useTransition();

  const lastQueryKeyRef = useRef<string | null>(initialData ? INITIAL_QUERY_KEY : null);

  // Modals state
  const [isOfficerModalOpen, setIsOfficerModalOpen] = useState(false);
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [suspendingUser, setSuspendingUser] = useState<any | null>(null);
  const [selectedDrawerUser, setSelectedDrawerUser] = useState<any | null>(null);
  const [pendingConfirmAction, setPendingConfirmAction] = useState<{
    type: "reset_password" | "reactivate";
    user: any;
  } | null>(null);
  const [isConfirmSubmitting, setIsConfirmSubmitting] = useState(false);

  // One-time Temporary Password Modal state
  const [tempPasswordModal, setTempPasswordModal] = useState<{
    isOpen: boolean;
    tempPassword: string;
    userName?: string;
    userEmail?: string;
    isReset?: boolean;
  }>({
    isOpen: false,
    tempPassword: "",
    userName: "",
    userEmail: "",
    isReset: false,
  });

  // Debounce search input
  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed === debouncedSearch) return;
    const handler = setTimeout(() => {
      setDebouncedSearch(trimmed);
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [search, debouncedSearch]);

  // Load live data from getManagedUsers on explicit filter/tab/page/mutation events
  const loadData = useCallback(async () => {
    setLoading(true);
    setHasError(false);
    try {
      const res = await getManagedUsers({
        search: debouncedSearch || undefined,
        tab: activeTab,
        page: currentPage,
        pageSize,
      });

      if (res.error) {
        setHasError(true);
        setUsersList([]);
        setTotalCount(0);
        return;
      }

      setUsersList(res.users || []);
      setTotalCount(res.totalCount || 0);

      // Keep drawer user updated if open
      setSelectedDrawerUser((prev: any) => {
        if (!prev) return null;
        const updated = (res.users || []).find((u: any) => u.id === prev.id);
        return updated || prev;
      });
    } catch (err) {
      console.error("[AdminUsersPage] Failed to fetch users:", err);
      setHasError(true);
      setUsersList([]);
      setTotalCount(0);
    } finally {
      setLoading(false);
    }
  }, [activeTab, debouncedSearch, currentPage]);

  useEffect(() => {
    const queryKey = JSON.stringify({
      tab: activeTab,
      search: debouncedSearch,
      page: currentPage,
    });
    if (lastQueryKeyRef.current === queryKey) {
      return;
    }
    lastQueryKeyRef.current = queryKey;
    startTransition(() => {
      loadData();
    });
  }, [activeTab, debouncedSearch, currentPage, loadData]);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  // Handler for opening Temp Password Modal
  const handleOpenTempPassword = (data: {
    tempPassword: string;
    name?: string;
    email?: string;
    isReset?: boolean;
  }) => {
    setTempPasswordModal({
      isOpen: true,
      tempPassword: data.tempPassword,
      userName: data.name,
      userEmail: data.email,
      isReset: data.isReset || false,
    });
  };

  // Close Temp Password Modal and purge password from state
  const handleCloseTempPassword = () => {
    setTempPasswordModal({
      isOpen: false,
      tempPassword: "",
      userName: "",
      userEmail: "",
      isReset: false,
    });
    loadData();
  };

  // Quick Reset Password action from table
  const handleQuickResetPassword = (user: any) => {
    if (user.status === "suspended") {
      toast.error("Cannot reset password for a suspended account. Reactivate the account first.");
      return;
    }

    setPendingConfirmAction({ type: "reset_password", user });
  };

  // Quick Reactivate action from table
  const handleQuickReactivate = (user: any) => {
    setPendingConfirmAction({ type: "reactivate", user });
  };

  const handleExecuteConfirmAction = async () => {
    if (!pendingConfirmAction) return;
    const { type, user } = pendingConfirmAction;
    setIsConfirmSubmitting(true);

    try {
      if (type === "reset_password") {
        const res = await resetTemporaryPassword(user.id);
        if (res.success && res.tempPassword) {
          toast.success("New temporary password generated successfully.");
          setPendingConfirmAction(null);
          handleOpenTempPassword({
            tempPassword: res.tempPassword,
            name: user.name,
            email: user.email,
            isReset: true,
          });
        } else {
          toast.error(res.error || "Failed to reset temporary password.");
        }
      } else {
        const res = await reactivateAccount(user.id);
        if (res.success) {
          toast.success(`Account for ${user.name} reactivated.`);
          setPendingConfirmAction(null);
          loadData();
        } else {
          toast.error(res.error || "Failed to reactivate account.");
        }
      }
    } catch (err: any) {
      toast.error(err?.message || "An unexpected error occurred.");
    } finally {
      setIsConfirmSubmitting(false);
    }
  };

  // Empty state copy depending on active tab
  const getEmptyStateConfig = () => {
    if (debouncedSearch) {
      return {
        icon: Search,
        title: "No accounts match your search",
        description: `No staff or administrator accounts match "${debouncedSearch}". Try clearing your search term.`,
        actionLabel: "Clear Search",
        onAction: () => setSearch(""),
      };
    }

    switch (activeTab) {
      case "officer":
        return {
          icon: UserCheck,
          title: "No staff officers provisioned yet",
          description:
            "No municipal officers have been created. Provision officers with designated zone jurisdictions.",
          actionLabel: "Provision Officer",
          onAction: () => setIsOfficerModalOpen(true),
        };
      case "admin":
        return {
          icon: ShieldCheck,
          title: "No administrators found",
          description: "There are currently no additional administrative accounts.",
          actionLabel: "Provision Administrator",
          onAction: () => setIsAdminModalOpen(true),
        };
      case "pending":
        return {
          icon: Clock,
          title: "No pending first logins",
          description:
            "All provisioned staff and administrators have completed their mandatory first-login password change.",
        };
      case "suspended":
        return {
          icon: AlertCircle,
          title: "No suspended accounts",
          description:
            "There are currently no suspended municipal staff or administrative accounts.",
        };
      case "all":
      default:
        return {
          icon: Users,
          title: "No staff or admin accounts found",
          description:
            "Get started by provisioning municipal staff officers or platform administrators.",
          actionLabel: "Provision Officer",
          onAction: () => setIsOfficerModalOpen(true),
        };
    }
  };

  return (
    <div className="space-y-6 min-w-0">
      {/* Top Header & Action Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Users className="h-7 w-7 text-primary shrink-0" />
            <span>Staff & Access Management</span>
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Controlled offline provisioning, zone jurisdictions, and account lifecycle for
            municipal officers and administrators.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => setIsAdminModalOpen(true)}
            className="gap-2 border-indigo-300 text-indigo-900 hover:bg-indigo-50"
          >
            <ShieldAlert className="h-4 w-4 text-indigo-600" />
            <span>Provision Administrator</span>
          </Button>

          <Button
            type="button"
            variant="primary"
            onClick={() => setIsOfficerModalOpen(true)}
            className="gap-2 bg-teal-700 hover:bg-teal-800"
          >
            <UserCheck className="h-4 w-4" />
            <span>Provision Officer</span>
          </Button>
        </div>
      </div>

      {/* 5 Radix Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => {
          setActiveTab(val as TabType);
          setCurrentPage(1);
        }}
        className="space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <TabsList className="bg-slate-100 p-1 flex-wrap h-auto">
            <TabsTrigger value="all" className="text-xs sm:text-sm">
              All Accounts
            </TabsTrigger>
            <TabsTrigger value="officer" className="text-xs sm:text-sm">
              Officers
            </TabsTrigger>
            <TabsTrigger value="admin" className="text-xs sm:text-sm">
              Administrators
            </TabsTrigger>
            <TabsTrigger value="pending" className="text-xs sm:text-sm">
              Pending First Login
            </TabsTrigger>
            <TabsTrigger value="suspended" className="text-xs sm:text-sm">
              Suspended Accounts
            </TabsTrigger>
          </TabsList>

          <span className="text-xs font-mono font-bold bg-white border border-slate-200 px-3 py-1.5 rounded-md shadow-2xs self-start sm:self-auto text-slate-700 shrink-0">
            {totalCount} total account{totalCount === 1 ? "" : "s"}
          </span>
        </div>

        {/* Search Input */}
        <div className="max-w-md relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            type="text"
            placeholder="Search accounts by name or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 text-sm"
          />
        </div>

        {/* Tab Content Display */}
        <TabsContent value={activeTab} className="mt-0 space-y-4">
          {loading ? (
            <SkeletonTableRows rows={6} />
          ) : hasError ? (
            <ErrorState
              title="Failed to load managed accounts"
              message="Could not retrieve staff and administrator accounts from the database. Please try again."
              onRetry={loadData}
            />
          ) : usersList.length === 0 ? (
            <EmptyState {...getEmptyStateConfig()} />
          ) : (
            <>
              <UserTable
                users={usersList}
                onSelectUser={(user) => setSelectedDrawerUser(user)}
                onSuspendUser={(user) => setSuspendingUser(user)}
                onReactivateUser={handleQuickReactivate}
                onResetPassword={handleQuickResetPassword}
              />

              {/* Pagination Controls */}
              <div className="p-4 border border-slate-200 rounded-lg bg-white flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600 shadow-2xs">
                <span>
                  Showing {Math.min(totalCount, (currentPage - 1) * pageSize + 1)} to{" "}
                  {Math.min(totalCount, currentPage * pageSize)} of {totalCount} account
                  {totalCount === 1 ? "" : "s"}
                </span>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="h-8 px-2.5 gap-1"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span>Previous</span>
                  </Button>
                  <span className="font-bold text-slate-900 px-2">
                    {currentPage} / {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="h-8 px-2.5 gap-1"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </TabsContent>
      </Tabs>

      {/* Provision Officer Modal */}
      <ProvisionOfficerModal
        isOpen={isOfficerModalOpen}
        onClose={() => setIsOfficerModalOpen(false)}
        onSuccess={(result) => {
          handleOpenTempPassword({
            tempPassword: result.tempPassword,
            name: result.name,
            email: result.email,
            isReset: false,
          });
          loadData();
        }}
      />

      {/* Provision Administrator Modal */}
      <ProvisionAdminModal
        isOpen={isAdminModalOpen}
        onClose={() => setIsAdminModalOpen(false)}
        onSuccess={(result) => {
          handleOpenTempPassword({
            tempPassword: result.tempPassword,
            name: result.name,
            email: result.email,
            isReset: false,
          });
          loadData();
        }}
      />

      {/* One-Time Temporary Password Display Modal */}
      <TempPasswordModal
        isOpen={tempPasswordModal.isOpen}
        onClose={handleCloseTempPassword}
        tempPassword={tempPasswordModal.tempPassword}
        userName={tempPasswordModal.userName}
        userEmail={tempPasswordModal.userEmail}
        isReset={tempPasswordModal.isReset}
      />

      {/* User Suspension Confirmation Dialog */}
      <UserSuspensionDialog
        isOpen={!!suspendingUser}
        onClose={() => setSuspendingUser(null)}
        user={suspendingUser}
        onSuccess={() => {
          loadData();
          if (selectedDrawerUser && selectedDrawerUser.id === suspendingUser?.id) {
            setSelectedDrawerUser(null);
          }
        }}
      />

      {/* User Detail Slide-over Sheet Drawer */}
      <UserDetailDrawer
        isOpen={!!selectedDrawerUser}
        onClose={() => setSelectedDrawerUser(null)}
        user={selectedDrawerUser}
        onUserUpdated={loadData}
        onResetPasswordSuccess={(data) => {
          handleOpenTempPassword(data);
          loadData();
        }}
        onOpenSuspendDialog={(user) => {
          setSuspendingUser(user);
        }}
      />

      {/* Accessible Confirmation Dialog for Temporary Password Reset & Account Reactivation */}
      <ConfirmDialog
        isOpen={!!pendingConfirmAction}
        onClose={() => {
          if (!isConfirmSubmitting) setPendingConfirmAction(null);
        }}
        onConfirm={handleExecuteConfirmAction}
        isLoading={isConfirmSubmitting}
        title={
          pendingConfirmAction?.type === "reset_password"
            ? "Issue New Temporary Password"
            : "Reactivate User Account"
        }
        description={
          pendingConfirmAction?.type === "reset_password"
            ? `Issue a new one-time temporary password for ${pendingConfirmAction.user.name}? The user will be required to change it on next sign-in.`
            : `Reactivate account for ${pendingConfirmAction?.user?.name}? The user will regain access immediately.`
        }
        confirmLabel={
          pendingConfirmAction?.type === "reset_password"
            ? "Issue Temp Password"
            : "Reactivate Account"
        }
        variant="primary"
      />
    </div>
  );
}
