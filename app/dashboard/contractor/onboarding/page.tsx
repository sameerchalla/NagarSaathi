"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  upsertContractorProfile as serverUpsertProfile,
  getContractorProfile,
} from "@/actions/contractors";
import { getCategoriesAndZones } from "@/actions/grievances";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { VerificationBadge } from "@/components/grievances/bid-status-badge";
import { HardHat, CheckCircle2, AlertCircle, XCircle, Clock, MapPin, Send, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export default function ContractorOnboardingPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<any>(null);
  const [categoriesList, setCategoriesList] = useState<any[]>([]);
  const [zonesList, setZonesList] = useState<any[]>([]);

  const [businessName, setBusinessName] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [tradeCategoryId, setTradeCategoryId] = useState("");
  const [preferredZones, setPreferredZones] = useState<string[]>([]);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const [profileRes, metaRes] = await Promise.all([
          getContractorProfile(),
          getCategoriesAndZones(),
        ]);

        const cats = metaRes.ok && metaRes.data?.categories?.length
          ? metaRes.data.categories
          : [];
        const zns = metaRes.ok && metaRes.data?.zones?.length
          ? metaRes.data.zones
          : [];

        setCategoriesList(cats);
        setZonesList(zns);

        let activeProf = null;
        if (profileRes.ok && profileRes.data) {
          activeProf = profileRes.data;
        }

        setProfile(activeProf);

        if (activeProf) {
          setBusinessName(activeProf.business_name || "");
          setLicenseNumber(activeProf.license_number || "");
          setTradeCategoryId(activeProf.trade_category_id || cats[0]?.id || "");
          setPreferredZones(activeProf.preferred_zones || (zns[0] ? [zns[0].name] : []));
          setIsEditing(activeProf.status === "rejected");
        } else {
          setTradeCategoryId(cats[0]?.id || "");
          setPreferredZones(zns[0] ? [zns[0].name] : []);
          setIsEditing(true);
        }
      } catch {
        setIsEditing(true);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const toggleZone = (zoneName: string) => {
    if (preferredZones.includes(zoneName)) {
      if (preferredZones.length === 1) return; // at least 1 zone required
      setPreferredZones(preferredZones.filter((z) => z !== zoneName));
    } else {
      if (preferredZones.length >= 10) return; // max 10 zones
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
        setProfile((prev: any) => ({
          ...prev,
          business_name: businessName.trim(),
          license_number: licenseNumber.trim(),
          trade_category_id: tradeCategoryId,
          preferred_zones: preferredZones,
          status: "pending",
        }));
        setIsEditing(false);
      } else {
        setErrors({ form: res.error.message || "Failed to submit profile." });
      }
    } catch (err: any) {
      setErrors({ form: err?.message || "Failed to submit profile." });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center space-y-3">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-xs text-slate-500">Loading contractor onboarding profile...</p>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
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
            <XCircle className="h-5 w-5" />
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
            <Clock className="h-5 w-5 text-amber-600" />
            <span>Verification Pending Municipal Audit</span>
          </div>
          <p className="text-amber-800 leading-relaxed">
            Your registration is currently queued for inspection in the Admin Verification Center. Once municipal officials review your license number and trade classification, your status will become Approved and matching opportunities will unlock automatically.
          </p>
          <div className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsEditing(true)}
              className="text-xs bg-white text-slate-800 border-amber-300"
            >
              Modify Submitted Information
            </Button>
          </div>
        </div>
      )}

      {/* Approved Summary Card if Approved and not editing */}
      {profile?.status === "approved" && !isEditing && (
        <Card className="border-emerald-200 bg-emerald-50/20 shadow-sm">
          <CardHeader className="p-6 pb-4 border-b border-emerald-100 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-xl font-bold text-slate-900">
                {profile.business_name}
              </CardTitle>
              <div className="text-xs text-slate-500 font-mono mt-0.5">
                License: {profile.license_number}
              </div>
            </div>
            <VerificationBadge status="approved" />
          </CardHeader>
          <CardContent className="p-6 space-y-4 text-sm">
            <div className="flex items-center justify-between py-2 border-b border-slate-100">
              <span className="text-slate-500">Trade Specialization</span>
              <span className="font-bold text-slate-900">
                {profile.categories?.name || profile.trade_category_name || "Civic Utilities"}
              </span>
            </div>

            <div className="space-y-2 py-2">
              <span className="text-slate-500 block">
                Authorized Service Zones ({profile.preferred_zones?.length || 0})
              </span>
              <div className="flex flex-wrap gap-1.5">
                {profile.preferred_zones?.map((z: string) => (
                  <span
                    key={z}
                    className="px-2.5 py-1 rounded bg-white border border-slate-200 text-xs font-semibold text-slate-800"
                  >
                    {z}
                  </span>
                ))}
              </div>
            </div>

            <div className="pt-4 flex justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsEditing(true)}
                className="text-xs font-semibold"
              >
                Update Profile & Zones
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
              {/* Business Name */}
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-800">
                  Registered Business / Enterprise Name <span className="text-destructive">*</span>
                </label>
                <Input
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g. Patel Civic Infra & Roadworks"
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
                  placeholder="e.g. MUNI/PWD/2024/0981"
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
                <div className="flex items-center justify-between">
                  <label className="text-sm font-semibold text-slate-800">
                    Preferred Service Zones <span className="text-destructive">*</span>
                  </label>
                  <span className="text-xs text-slate-500 font-medium">
                    {preferredZones.length} / 10 selected
                  </span>
                </div>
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
                {errors.preferredZones && (
                  <p className="text-xs text-destructive font-medium">{errors.preferredZones}</p>
                )}
              </div>
            </CardContent>

            <CardFooter className="flex items-center justify-between border-t border-slate-100 p-6 bg-slate-50/50">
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
