"use client";

import React, { useRef, useState } from "react";
import { UploadCloud, X, AlertCircle, Image as ImageIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ImageDropzoneProps {
  label: string;
  description?: string;
  minCount?: number;
  maxCount?: number;
  value: string[];
  onChange: (urls: string[]) => void;
  error?: string;
}

export function ImageDropzone({
  label,
  description = "Upload 1 to 5 images (WebP, JPEG, PNG up to 5 MB each)",
  minCount = 1,
  maxCount = 5,
  value = [],
  onChange,
  error,
}: ImageDropzoneProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError(null);

    const validFiles: File[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file.type.match(/^image\/(jpeg|png|webp)$/)) {
        setUploadError(`File ${file.name} is not a supported format (WebP, JPEG, PNG only).`);
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setUploadError(`File ${file.name} exceeds the 5 MB limit. Please compress it and retry.`);
        return;
      }
      validFiles.push(file);
    }

    if (value.length + validFiles.length > maxCount) {
      setUploadError(`You can upload at most ${maxCount} photos in total.`);
      return;
    }

    // Convert each file to data URL for client-side preview and staged upload
    const promises = validFiles.map((file) => {
      return new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          resolve(reader.result as string);
        };
        reader.readAsDataURL(file);
      });
    });

    Promise.all(promises).then((urls) => {
      onChange([...value, ...urls]);
    });
  };

  const handleRemove = (indexToRemove: number) => {
    onChange(value.filter((_, i) => i !== indexToRemove));
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    handleFiles(e.dataTransfer.files);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <label className="text-sm font-semibold text-slate-800">
          {label} <span className="text-destructive">*</span>
        </label>
        <span className="text-xs text-slate-500 font-medium">
          {value.length} / {maxCount} uploaded (min {minCount})
        </span>
      </div>

      {description && <p className="text-xs text-slate-500">{description}</p>}

      {/* Drop Target Area */}
      {value.length < maxCount && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={cn(
            "relative flex flex-col items-center justify-center p-6 min-h-[160px] rounded-lg border-2 border-dashed cursor-pointer transition-colors text-center select-none",
            isDragOver
              ? "border-primary bg-primary-50/50"
              : error || uploadError
              ? "border-destructive/60 bg-rose-50/30 hover:bg-rose-50/50"
              : "border-slate-300 bg-slate-50/50 hover:bg-slate-100/60 hover:border-slate-400"
          )}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          aria-label={label}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => handleFiles(e.target.files)}
          />
          <div className="p-3 rounded-full bg-white shadow-sm border border-slate-200 mb-2">
            <UploadCloud className="h-6 w-6 text-primary" />
          </div>
          <p className="text-sm font-semibold text-slate-800">
            Click to upload or drag & drop photos
          </p>
          <p className="text-xs text-slate-500 mt-1">
            WebP, JPEG, PNG (maximum 5 MB each)
          </p>
        </div>
      )}

      {/* Thumbnails list */}
      {value.length > 0 && (
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-3 pt-1">
          {value.map((url, index) => (
            <div
              key={index}
              className="relative aspect-square rounded-md overflow-hidden border border-slate-200 bg-slate-100 group shadow-sm"
            >
              <img
                src={url}
                alt={`Uploaded image ${index + 1}`}
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() => handleRemove(index)}
                className="absolute top-1 right-1 p-1.5 rounded-full bg-slate-900/80 text-white hover:bg-destructive focus:outline-none focus:ring-2 focus:ring-white transition-colors min-h-[28px] min-w-[28px] flex items-center justify-center"
                title="Remove photo"
                aria-label={`Remove photo ${index + 1}`}
              >
                <X className="h-4 w-4" />
              </button>
              <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-900/70 text-white">
                #{index + 1}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Errors */}
      {(uploadError || error) && (
        <div className="flex items-center gap-1.5 text-xs text-destructive font-medium mt-1">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{uploadError || error}</span>
        </div>
      )}
    </div>
  );
}
