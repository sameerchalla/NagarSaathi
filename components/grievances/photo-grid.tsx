"use client";

import React, { useState } from "react";
import { PhotoLightbox } from "./photo-lightbox";
import { Eye, Image as ImageIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PhotoGridProps {
  photos: string[];
  beforePhotos?: string[];
  afterPhotos?: string[];
  className?: string;
}

export function PhotoGrid({
  photos,
  beforePhotos = [],
  afterPhotos = [],
  className,
}: PhotoGridProps) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState(0);

  // Consolidate images with labels for lightbox
  const allImages = [
    ...photos.map((url, i) => ({ url, label: `Filing Evidence #${i + 1}` })),
    ...beforePhotos.map((url, i) => ({ url, label: `Before Work Proof #${i + 1}` })),
    ...afterPhotos.map((url, i) => ({ url, label: `After Fix Proof #${i + 1}` })),
  ];

  const handleOpenPhoto = (index: number) => {
    setSelectedPhotoIndex(index);
    setLightboxOpen(true);
  };

  return (
    <div className={cn("space-y-4", className)}>
      {/* Citizen Filing Photos */}
      {photos.length > 0 && (
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
            <ImageIcon className="h-3.5 w-3.5 text-primary" />
            <span>Citizen Photographic Evidence ({photos.length})</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {photos.map((url, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleOpenPhoto(idx)}
                className="group relative aspect-[4/3] rounded-lg overflow-hidden border border-slate-200 bg-slate-100 hover:border-primary/50 focus:outline-none focus:ring-2 focus:ring-ring transition-all"
                aria-label={`View photo evidence ${idx + 1}`}
              >
                <img
                  src={url}
                  alt={`Citizen photo evidence ${idx + 1}`}
                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/30 transition-colors flex items-center justify-center">
                  <span className="opacity-0 group-hover:opacity-100 p-2 rounded-full bg-white/90 text-slate-800 shadow-sm transition-opacity">
                    <Eye className="h-4 w-4" />
                  </span>
                </div>
                <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-900/75 text-white">
                  Photo #{idx + 1}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Before & After Comparison Photos for Resolved tickets */}
      {(beforePhotos.length > 0 || afterPhotos.length > 0) && (
        <div className="pt-2 border-t border-slate-200">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-600 mb-3">
            Contractor Verified Fix Proof
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Before Group */}
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold uppercase bg-amber-100 text-amber-800 border border-amber-300">
                Before Fix
              </span>
              <div className="grid grid-cols-2 gap-2">
                {beforePhotos.map((url, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => handleOpenPhoto(photos.length + i)}
                    className="group relative aspect-[4/3] rounded overflow-hidden border border-slate-200 bg-white hover:border-amber-500 focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <img
                      src={url}
                      alt={`Before repair ${i + 1}`}
                      className="h-full w-full object-cover transition-transform group-hover:scale-105"
                    />
                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-900/80 text-white">
                      Before #{i + 1}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* After Group */}
            <div className="p-3 rounded-lg border border-slate-200 bg-emerald-50/50 space-y-2">
              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold uppercase bg-emerald-100 text-emerald-800 border border-emerald-300">
                After Fix (Completed)
              </span>
              <div className="grid grid-cols-2 gap-2">
                {afterPhotos.map((url, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => handleOpenPhoto(photos.length + beforePhotos.length + i)}
                    className="group relative aspect-[4/3] rounded overflow-hidden border border-slate-200 bg-white hover:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <img
                      src={url}
                      alt={`After repair ${i + 1}`}
                      className="h-full w-full object-cover transition-transform group-hover:scale-105"
                    />
                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-950/80 text-white">
                      After #{i + 1}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox dialog */}
      <PhotoLightbox
        isOpen={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
        images={allImages}
        initialIndex={selectedPhotoIndex}
      />
    </div>
  );
}
