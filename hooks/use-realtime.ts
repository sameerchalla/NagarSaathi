"use client";

import { useEffect, useRef } from "react";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

export type RealtimeSubscription = {
  table: "grievances" | "status_history" | "contractor_bids" | "contractor_profiles";
  event?: "INSERT" | "UPDATE" | "DELETE" | "*";
  filter?: string; // e.g. `grievance_id=eq.${id}`
};

export type UseRealtimeOptions = {
  channelName?: string;
  table?: "grievances" | "status_history" | "contractor_bids" | "contractor_profiles";
  event?: "INSERT" | "UPDATE" | "DELETE" | "*";
  filter?: string;
  subs?: RealtimeSubscription[];
  onChange?: (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => void;
  onStatus?: (status: "live" | "reconnecting") => void;
  onReconcile?: () => void;
};

/**
 * NagarSaathi Canonical Realtime Hook
 * Follows the contract from architecture.md §5.2.
 * Supports both object options and legacy positional parameters.
 * Deduplicates events across re-joins, triggers server reconciliation on reconnect
 * and tab visibility restore, and handles unmount cleanup strictly.
 */
export function useRealtime(
  optionsOrChannel: string | UseRealtimeOptions,
  subsParam?: RealtimeSubscription[],
  onChangeParam?: (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => void,
  onStatusParam?: (status: "live" | "reconnecting") => void,
  onReconcileParam?: () => void
) {
  let channelName = "db-changes";
  let subs: RealtimeSubscription[] = [];
  let onChange: ((payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => void) | undefined;
  let onStatus: ((status: "live" | "reconnecting") => void) | undefined;
  let onReconcile: (() => void) | undefined;

  if (typeof optionsOrChannel === "string") {
    channelName = optionsOrChannel;
    subs = subsParam || [];
    onChange = onChangeParam;
    onStatus = onStatusParam;
    onReconcile = onReconcileParam;
  } else if (optionsOrChannel && typeof optionsOrChannel === "object") {
    channelName = optionsOrChannel.channelName || `db-${optionsOrChannel.table || "sync"}`;
    if (optionsOrChannel.subs && optionsOrChannel.subs.length > 0) {
      subs = optionsOrChannel.subs;
    } else if (optionsOrChannel.table) {
      subs = [
        {
          table: optionsOrChannel.table,
          event: optionsOrChannel.event || "*",
          filter: optionsOrChannel.filter,
        },
      ];
    }
    onChange = optionsOrChannel.onChange;
    onStatus = optionsOrChannel.onStatus;
    onReconcile = optionsOrChannel.onReconcile;
  }

  const seen = useRef<Map<string, number>>(new Map()); // dedup: commit_timestamp+id, 30s TTL
  const wasDisconnected = useRef(false);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const onStatusRef = useRef(onStatus);
  onStatusRef.current = onStatus;

  const onReconcileRef = useRef(onReconcile);
  onReconcileRef.current = onReconcile;

  useEffect(() => {
    if (subs.length === 0 && !onReconcileRef.current) return;

    const supabase = createClient();
    const channel = supabase.channel(channelName);

    for (const s of subs) {
      channel.on(
        "postgres_changes",
        {
          event: s.event || "*",
          schema: "public",
          table: s.table,
          filter: s.filter,
        },
        (payload) => {
          const row = (payload.new ?? payload.old) as { id?: string } | undefined;
          const key = `${payload.commit_timestamp}:${payload.table}:${row?.id ?? ""}`;
          const now = Date.now();

          // Prune seen entries older than 30s
          for (const [k, t] of seen.current) {
            if (now - t > 30_000) seen.current.delete(k);
          }

          if (seen.current.has(key)) return; // dedup across reconnects
          seen.current.set(key, now);

          onChangeRef.current?.(payload);
          onReconcileRef.current?.();
        }
      );
    }

    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        onStatusRef.current?.("live");
        if (wasDisconnected.current) {
          // Reconnection gap healing: trigger authoritative server-side reconciliation
          onReconcileRef.current?.();
          wasDisconnected.current = false;
        }
      }
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        wasDisconnected.current = true;
        onStatusRef.current?.("reconnecting");
      }
    });

    // Reconnection listener on tab visibility restore
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        onReconcileRef.current?.();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      void supabase.removeChannel(channel);
    };
  }, [channelName, JSON.stringify(subs)]);
}
