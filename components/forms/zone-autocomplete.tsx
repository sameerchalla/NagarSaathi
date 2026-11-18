"use client";

import React, { useState } from "react";
import { Zone } from "@/types/domain";
import { MapPin, ChevronDown, Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ZoneAutocompleteProps {
  zones: Zone[];
  value: string;
  onChange: (zone: string) => void;
  error?: string;
  label?: string;
}

export function ZoneAutocomplete({
  zones,
  value,
  onChange,
  error,
  label = "Municipal Zone",
}: ZoneAutocompleteProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const filteredZones = zones.filter((z) =>
    z.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const selectedZone = zones.find((z) => z.name === value);

  return (
    <div className="relative space-y-1.5">
      <label className="text-sm font-semibold text-slate-800 flex items-center justify-between">
        <span>
          {label} <span className="text-destructive">*</span>
        </span>
        <span className="text-xs font-normal text-slate-500">Controlled municipal list</span>
      </label>

      {/* Select Box Trigger */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          "flex min-h-[44px] w-full items-center justify-between rounded-sm border bg-white px-3 py-2 text-base text-left",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 transition-colors",
          error
            ? "border-destructive text-destructive"
            : "border-border hover:border-slate-300 text-slate-900"
        )}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        <span className="flex items-center gap-2 truncate">
          <MapPin className="h-4 w-4 text-primary shrink-0" />
          <span className={selectedZone ? "font-medium" : "text-slate-400"}>
            {selectedZone ? selectedZone.name : "Select municipal zone..."}
          </span>
        </span>
        <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
      </button>

      {/* Dropdown Options */}
      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setIsOpen(false)}
            aria-hidden="true"
          />
          <div
            className="absolute left-0 top-full z-50 mt-1 max-h-60 w-full overflow-auto rounded-md border border-slate-200 bg-white p-1 shadow-elevation-2"
            role="listbox"
          >
            <div className="p-1.5 border-b border-slate-100 mb-1">
              <input
                type="text"
                placeholder="Search municipal zones..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full text-sm px-2 py-1.5 rounded border border-slate-200 focus:outline-none focus:ring-1 focus:ring-primary"
                autoFocus
              />
            </div>
            {filteredZones.length === 0 ? (
              <div className="p-3 text-center text-xs text-slate-500">
                No matching municipal zones found.
              </div>
            ) : (
              filteredZones.map((zone) => {
                const isSelected = zone.name === value;
                return (
                  <button
                    key={zone.name}
                    type="button"
                    onClick={() => {
                      onChange(zone.name);
                      setIsOpen(false);
                      setSearchQuery("");
                    }}
                    className={cn(
                      "flex w-full min-h-[38px] items-center justify-between rounded px-3 py-2 text-sm text-left transition-colors",
                      isSelected
                        ? "bg-primary/10 text-primary font-semibold"
                        : "hover:bg-slate-50 text-slate-800"
                    )}
                    role="option"
                    aria-selected={isSelected}
                  >
                    <span>{zone.name}</span>
                    {isSelected && <Check className="h-4 w-4 text-primary" />}
                  </button>
                );
              })
            )}
          </div>
        </>
      )}

      {error && <p className="text-xs text-destructive font-medium">{error}</p>}
    </div>
  );
}
