"use client";

import React from "react";
import { Category } from "@/types/domain";
import { cn } from "@/lib/utils";

export interface CategorySelectProps {
  categories: Category[];
  value: string;
  onChange: (categoryId: string) => void;
  error?: string;
  label?: string;
}

export function CategorySelect({
  categories,
  value,
  onChange,
  error,
  label = "Grievance Category",
}: CategorySelectProps) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm font-semibold text-slate-800 flex items-center justify-between">
        <span>
          {label} <span className="text-destructive">*</span>
        </span>
      </label>

      <div className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={cn(
            "flex min-h-[44px] w-full rounded-sm border bg-white px-3 py-2 text-base text-slate-900",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 transition-colors",
            error ? "border-destructive text-destructive" : "border-border hover:border-slate-300"
          )}
          aria-invalid={error ? "true" : undefined}
        >
          <option value="" disabled>
            Select grievance category...
          </option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name} — {cat.description}
            </option>
          ))}
        </select>
      </div>

      {error && <p className="text-xs text-destructive font-medium">{error}</p>}
    </div>
  );
}
