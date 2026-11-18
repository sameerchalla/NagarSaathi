"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Category } from "@/types/domain";
import { CategorySelect } from "@/components/forms/category-select";
import { ZoneAutocomplete } from "@/components/forms/zone-autocomplete";
import { ImageDropzone } from "@/components/forms/image-dropzone";
import { ArrowLeft, Send, AlertCircle, CheckCircle2 } from "lucide-react";
import { fileGrievance as serverFileGrievance, createUploadReservation, getCategoriesAndZones } from "@/actions/grievances";

export default function NewGrievancePage() {
  const router = useRouter();

  const [categories, setCategories] = useState<Category[]>([]);
  const [zones, setZones] = useState<{ name: string }[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [zone, setZone] = useState("");
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  React.useEffect(() => {
    getCategoriesAndZones().then((res) => {
      if (res.ok && res.data) {
        if (res.data.categories?.length) setCategories(res.data.categories as any);
        if (res.data.zones?.length) setZones(res.data.zones as any);
      }
    }).catch(() => {});
  }, []);

  const validate = () => {
    const newErrors: Record<string, string> = {};

    if (!categoryId) {
      newErrors.categoryId = "Please select a grievance category.";
    }
    if (!zone) {
      newErrors.zone = "Please select a valid municipal zone from the list.";
    }
    if (!description.trim()) {
      newErrors.description = "Description is required.";
    } else if (description.trim().length < 20) {
      newErrors.description = `Description must be at least 20 characters (currently ${description.trim().length}).`;
    } else if (description.trim().length > 2000) {
      newErrors.description = "Description cannot exceed 2000 characters.";
    }
    if (photos.length < 1) {
      newErrors.photos = "At least 1 photo evidence is required to file a report.";
    } else if (photos.length > 5) {
      newErrors.photos = "Maximum 5 photos allowed.";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setIsSubmitting(true);

    try {
      // 1. Obtain or generate an upload reservation slot
      let reservationId = crypto.randomUUID();
      try {
        const res = await createUploadReservation();
        if (res.ok) {
          reservationId = res.data.reservationId;
        }
      } catch {
        // Fallback to client-generated reservationId if reservation endpoint fails
      }

      // 2. Submit grievance via Server Action
      const result = await serverFileGrievance({
        id: reservationId,
        categoryId,
        zone,
        description: description.trim(),
        photos: photos.map((p, idx) => p.startsWith("data:") ? `grievances/${reservationId}/intake_${idx + 1}.jpg` : p),
      });

      setIsSubmitting(false);
      if (result.ok) {
        router.push(`/dashboard/citizen/grievances/${result.data.grievanceId}?new=true`);
        return;
      }

      setErrors({ form: result.error.message || "Failed to file grievance. Please try again." });
    } catch (err: any) {
      setIsSubmitting(false);
      setErrors({ form: err?.message || "Failed to file grievance. Please try again." });
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Back button */}
      <div>
        <Link
          href="/dashboard/citizen/grievances"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors p-1 -ml-1 rounded"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to My Grievances</span>
        </Link>
      </div>

      <Card className="border-slate-200 shadow-elevation-1">
        <CardHeader className="space-y-1.5 border-b border-slate-100 pb-5">
          <CardTitle className="text-2xl font-bold text-slate-900 tracking-tight">
            File a New Grievance
          </CardTitle>
          <CardDescription className="text-sm text-slate-600">
            Submit a verified complaint with photographic evidence for municipal triage.
          </CardDescription>
        </CardHeader>

        <form onSubmit={handleSubmit}>
          <CardContent className="p-6 space-y-6">
            {errors.form && (
              <div className="p-3 rounded-md bg-rose-50 border border-destructive/20 text-xs text-destructive flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errors.form}</span>
              </div>
            )}

            {/* Category Select */}
            <CategorySelect
              categories={categories}
              value={categoryId}
              onChange={(val) => {
                setCategoryId(val);
                if (errors.categoryId) setErrors((prev) => ({ ...prev, categoryId: "" }));
              }}
              error={errors.categoryId}
            />

            {/* Zone Autocomplete */}
            <ZoneAutocomplete
              zones={zones}
              value={zone}
              onChange={(val) => {
                setZone(val);
                if (errors.zone) setErrors((prev) => ({ ...prev, zone: "" }));
              }}
              error={errors.zone}
            />

            {/* Description */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-sm font-semibold text-slate-800">
                  Grievance Description <span className="text-destructive">*</span>
                </label>
                <span className="text-xs text-slate-500 font-mono">
                  {description.trim().length} / 2000 chars (min 20)
                </span>
              </div>
              <Textarea
                rows={4}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (errors.description) setErrors((prev) => ({ ...prev, description: "" }));
                }}
                placeholder="Describe the exact location, danger, or impact of the issue..."
                error={!!errors.description}
              />
              {errors.description && (
                <p className="text-xs text-destructive font-medium">{errors.description}</p>
              )}
            </div>

            {/* Photo Upload Dropzone (1-5 photos) */}
            <ImageDropzone
              label="Photographic Evidence"
              description="Upload 1 to 5 photos showing the civic defect (JPEG, PNG, WebP ≤ 5 MB)"
              minCount={1}
              maxCount={5}
              value={photos}
              onChange={(newPhotos) => {
                setPhotos(newPhotos);
                if (errors.photos) setErrors((prev) => ({ ...prev, photos: "" }));
              }}
              error={errors.photos}
            />
          </CardContent>

          <CardFooter className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-100 p-6 bg-slate-50/50">
            <Link href="/dashboard/citizen/grievances">
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </Link>

            <Button
              type="submit"
              size="lg"
              className="w-full sm:w-auto font-bold gap-2 shadow-sm"
              isLoading={isSubmitting}
            >
              <Send className="h-4 w-4" />
              <span>Submit Grievance</span>
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
