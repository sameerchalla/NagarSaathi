"use client";

import React, { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { upsertContractorProfile as serverUpsertProfile } from "@/actions/contractors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { VerificationBadge } from "@/components/grievances/bid-status-badge";
import { CheckCircle2, AlertCircle, XCircle, Clock, MapPin, Send } from "lucide-react";
import { cn } from "@/lib/utils";

interface ContractorOnboardingClientProps {
  initialProfile: any | null;
  initialCategories: any[];
  initialZones: { name: string }[];
}

export function ContractorOnboardingClient({
  initialProfile,
  initialCategories,
  initialZones,
}: ContractorOnboardingClientProps) {
  const router = useRouter();

  const [profile, setProfile] = useState<any>(initialProfile);
  const categoriesList = initialCategories;

  const zonesList = useMemo(() => {
    const zoneNameSet = new Set(initialZones.map((z) => z.name));
    const extraZones = (profile?.preferred_zones || [])
      .filter((name: string) => !zoneNameSet.has(name))
      .map((name: string) => ({ name }));
    return [...initialZones, ...extraZones];
  }, [initialZones, profile]);

  const [businessName, setBusinessName] = useState<string>(initialProfile?.business_name || "");
  const [licenseNumber, setLicenseNumber] = useState<string>(initialProfile?.license_number || "");
  const [tradeCategoryId, setTradeCategoryId] = useState<string>(
    initialProfile?.trade_category_id || initialCategories[0]?.id || ""
  );
  const [preferredZones, setPreferredZones] = useState<string[]>(() => {
    if (initialProfile?.preferred_zones && initialProfile.preferred_zones.length > 0) {
      return initialProfile.preferred_zones;
    }
    return initialZones[0] ? [initialZones[0].name] : [];
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isEditing, setIsEditing] = useState<boolean>(
    initialProfile ? initialProfile.status === "rejected" : true
  );

  const toggleZone = (zoneName: string) => {
    if (errors.preferredZones) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next.preferredZones;
        return next;
      });
    }
    if (preferredZones.includes(zoneName)) {
      if (preferredZones.length === 1) return;
      setPreferredZones(preferredZones.filter((z) => z !== zoneName));
    } else {
      if (preferredZones.length >= 10) return;
      setPreferredZones([...preferredZones, zoneName]);
    }
  };

  const validate = () => {
    const errs: Record<string, string> = {};

    if (!businessName.trim() || businessName.trim().length < 2) {
      errs.businessName = "Business name must be at least 2 characters.";
    }
    if (!licenseNumber.trim() || licenseNumber.trim().length < 4) {
      errs.licenseNumber = "Valid municipal contractor license number required (min 4 characters).";
    }
    if (!tradeCategoryId) {
      errs.tradeCategoryId = "Please select your primary trade specialization.";
    }
    if (preferredZones.length < 1) {
      errs.preferredZones = "Please select at least 1 preferred municipal service zone.";
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setIsSubmitting(true);
    try {
      const res = await serverUpsertProfile({
        businessName: businessName.trim(),
        licenseNumber: licenseNumber.trim(),
        tradeCategoryId,
        preferredZones,
      });

      if (res.ok) {
        const matchedCat = categoriesList.find((c) => c.id === tradeCategoryId);
        const nextStatus = res.data?.status || "pending";
        setProfile((prev: any) => ({
          ...prev,
          business_name: businessName.trim(),
          license_number: licenseNumber.trim(),
          trade_category_id: tradeCategoryId,
          trade_category_name: matchedCat?.name || prev?.trade_category_name,
          categories: matchedCat ? { name: matchedCat.name } : prev?.categories,
          preferred_zones: preferredZones,
          status: nextStatus,
        }));
        setIsEditing(false);
        router.refresh();
      } else {
        setErrors({ form: res.error.message || "Failed to submit profile." });
      }
    } catch (err: any) {
      setErrors({ form: err?.message || "Failed to submit profile." });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6 min-w-0">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          Contractor Onboarding & Credentials
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Submit and maintain your municipal trade certification and jurisdictional service zones.
        </p>
      </div>

      {/* Rejection Notification if Rejected */}
      {profile?.status === "rejected" && !isEditing && (
        <div className="p-5 rounded-lg border border-destructive/40 bg-rose-50 text-xs space-y-3">
          <div className="flex items-center gap-2 text-destructive font-bold text-sm">
            <XCircle className="h-5 w-5 shrink-0" />
            <span>Verification Rejected by Municipal Admin</span>
          </div>
          <p className="text-slate-800 leading-relaxed font-medium">
            <strong>Mandatory Reason:</strong> {profile.rejection_reason}
          </p>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => setIsEditing(true)}
            className="font-bold gap-1"
          >
            <span>Edit Profile & Resubmit Credentials</span>
          </Button>
        </div>
      )}

      {/* Pending Banner if Pending */}
      {profile?.status === "pending" && !isEditing && (
        <div className="p-5 rounded-lg border border-amber-300 bg-amber-50/80 text-xs space-y-2">
          <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
            <Clock className="h-5 w-5 text-amber-600 shrink-0" />
            <span>Verification Pending Municipal Audit</span>
          </div>
          <p className="text-amber-800 leading-relaxed">
            Your registration is currently queued for inspection in the Admin Verification Center. Once municipal officials review your license number and trade classification, your status will become Approved and matching opportunities will unlock automatically.
          </p>
        </div>
      )}

      {/* Submitted Profile & Credentials Summary Card */}
      {profile && !isEditing && (
        <Card
          className={cn(
            "shadow-sm",
            profile.status === "approved"
              ? "border-emerald-200 bg-emerald-50/20"
              : profile.status === "rejected"
              ? "border-rose-200 bg-rose-50/20"
              : "border-amber-200 bg-amber-50/20"
          )}
        >
          <CardHeader
            className={cn(
              "p-6 pb-4 border-b flex flex-row items-center justify-between gap-3 flex-wrap",
              profile.status === "approved"
                ? "border-emerald-100"
                : profile.status === "rejected"
                ? "border-rose-100"
                : "border-amber-100"
            )}
          >
            <div className="min-w-0">
              <CardTitle className="text-xl font-bold text-slate-900">
                {profile.business_name}
              </CardTitle>
              <div className="text-xs text-slate-500 font-mono mt-0.5 break-all">
                License: {profile.license_number}
              </div>
            </div>
            <VerificationBadge status={profile.status} />
          </CardHeader>
          <CardContent className="p-6 space-y-4 text-sm">
            <div className="flex items-center justify-between gap-2 py-2 border-b border-slate-100 flex-wrap">
              <span className="text-slate-500">Trade Specialization</span>
              <span className="font-bold text-slate-900">
                {profile.categories?.name || profile.trade_category_name || "Trade Specialization"}
              </span>
            </div>

            <div className="space-y-2 py-2">
              <span className="text-slate-500 block">
                {profile.status === "approved" ? "Authorized Service Zones" : "Preferred Service Zones"} (
                {profile.preferred_zones?.length || 0})
              </span>
              <div className="flex flex-wrap gap-1.5">
                {profile.preferred_zones && profile.preferred_zones.length > 0 ? (
                  profile.preferred_zones.map((z: string) => (
                    <span
                      key={z}
                      className="px-2.5 py-1 rounded bg-white border border-slate-200 text-xs font-semibold text-slate-800"
                    >
                      {z}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-slate-500 italic">No preferred zones selected</span>
                )}
              </div>
            </div>

            <div className="pt-4 flex justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsEditing(true)}
                className="text-xs font-semibold"
              >
                {profile.status === "approved" ? "Update Profile & Zones" : "Modify Submitted Information"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Editable Form */}
      {isEditing && (
        <Card className="border-slate-200 shadow-elevation-1">
          <CardHeader className="pb-4 border-b border-slate-100 space-y-1">
            <CardTitle className="text-xl font-bold">
              {profile ? "Edit Contractor Profile" : "New Contractor Registration"}
            </CardTitle>
            <CardDescription>
              Enter accurate business and trade details as registered with the Municipal Corporation.
            </CardDescription>
          </CardHeader>

          <form onSubmit={handleSubmit} noValidate>
            <CardContent className="p-6 space-y-5">
              {errors.form && (
                <div className="p-3 rounded-md bg-rose-50 border border-destructive/20 text-xs text-destructive flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{errors.form}</span>
                </div>
              )}

              {/* Business Name */}
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-800">
                  Registered Business / Enterprise Name <span className="text-destructive">*</span>
                </label>
                <Input
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g. Apex Civil & Infrastructure Works"
                  error={!!errors.businessName}
                />
                {errors.businessName && (
                  <p className="text-xs text-destructive font-medium">{errors.businessName}</p>
                )}
              </div>

              {/* License Number */}
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-800">
                  Municipal Contractor License Number <span className="text-destructive">*</span>
                </label>
                <Input
                  required
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value)}
                  placeholder="e.g. MUNI/PWD/2026/0123"
                  error={!!errors.licenseNumber}
                />
                {errors.licenseNumber && (
                  <p className="text-xs text-destructive font-medium">{errors.licenseNumber}</p>
                )}
                <p className="text-[11px] text-slate-500">
                  Format: Alphanumeric with hyphens or slashes. Validated against municipal records.
                </p>
              </div>

              {/* Trade Category */}
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-800">
                  Primary Trade Classification <span className="text-destructive">*</span>
                </label>
                <select
                  value={tradeCategoryId}
                  onChange={(e) => setTradeCategoryId(e.target.value)}
                  className="flex min-h-[44px] w-full rounded-sm border border-border bg-white px-3 py-2 text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  {categoriesList.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name} — {cat.description}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500">
                  In Phase 1, each contractor profile is certified for one primary trade category.
                </p>
              </div>

              {/* Preferred Zones (1 to 10) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-sm font-semibold text-slate-800">
                    Preferred Service Zones <span className="text-destructive">*</span>
                  </label>
                  <span className="text-xs text-slate-500 font-medium">
                    {preferredZones.length} / 10 selected
                  </span>
                </div>
                {zonesList.length === 0 ? (
                  <div className="p-4 rounded-md border border-amber-200 bg-amber-50/70 text-xs text-amber-900 flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      No municipal service zones are configured yet. Contractor registration requires at least one configured municipal zone — please contact your municipal administrator.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {zonesList.map((zone) => {
                      const isChecked = preferredZones.includes(zone.name);
                      return (
                        <button
                          key={zone.name}
                          type="button"
                          onClick={() => toggleZone(zone.name)}
                          className={cn(
                            "p-2.5 rounded border text-left flex items-center justify-between text-xs font-semibold transition-all min-h-[40px]",
                            isChecked
                              ? "bg-teal-50 border-teal-500 text-teal-900"
                              : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                          )}
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
                            <span className="truncate">{zone.name}</span>
                          </span>
                          {isChecked && <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
                {errors.preferredZones && (
                  <p className="text-xs text-destructive font-medium">{errors.preferredZones}</p>
                )}
              </div>
            </CardContent>

            <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-6 bg-slate-50/50">
              {profile && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsEditing(false)}
                >
                  Cancel
                </Button>
              )}

              <Button
                type="submit"
                size="lg"
                className="font-bold gap-2 ml-auto shadow-sm"
                isLoading={isSubmitting}
                disabled={isSubmitting || zonesList.length === 0}
              >
                <Send className="h-4 w-4" />
                <span>Submit for Verification</span>
              </Button>
            </CardFooter>
          </form>
        </Card>
      )}
    </div>
  );
}
