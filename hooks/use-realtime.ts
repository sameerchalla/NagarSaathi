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
 * and tab visibility restore (when an authenticated Supabase session exists),
 * and handles unmount cleanup strictly without triggering reconcile on unmount.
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

  const subsRef = useRef(subs);
  subsRef.current = subs;
  const subsKey = JSON.stringify(subs);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const onStatusRef = useRef(onStatus);
  onStatusRef.current = onStatus;

  const onReconcileRef = useRef(onReconcile);
  onReconcileRef.current = onReconcile;

  useEffect(() => {
    const activeSubs = subsRef.current;
    if (activeSubs.length === 0 && !onReconcileRef.current) return;

    let active = true;
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let visibilityAttached = false;

    const handleVisibilityChange = () => {
      if (!active) return;
      if (document.visibilityState === "visible") {
        onReconcileRef.current?.();
      }
    };

    async function initRealtime() {
      try {
        // In demo mode without a Supabase Auth JWT session, skip realtime websocket
        // subscriptions and background reconcile POSTs to avoid aborted requests.
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!active || !session?.user) {
          return;
        }

        const rtChannel = supabase.channel(channelName);
        channel = rtChannel;

        for (const s of activeSubs) {
          rtChannel.on(
            "postgres_changes",
            {
              event: s.event || "*",
              schema: "public",
              table: s.table,
              filter: s.filter,
            },
            (payload) => {
              if (!active) return;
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

        rtChannel.subscribe((status) => {
          if (!active) return;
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

        document.addEventListener("visibilitychange", handleVisibilityChange);
        visibilityAttached = true;
      } catch {
        // Ignore realtime initialization failures when session is unavailable
      }
    }

    void initRealtime();

    return () => {
      active = false;
      if (visibilityAttached) {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [channelName, subsKey]);
}
