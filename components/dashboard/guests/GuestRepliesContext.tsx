"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { cleaningRepository } from "@/lib/cleaning/repository";
import { guestRepliesRepository } from "@/lib/guest-replies/repository";
import { guestRepliesSource } from "@/lib/guest-replies/source";
import type { AISettings, Conversation, GuestRepliesSnapshot, PropertyRef } from "@/lib/guest-replies/types";

type GuestRepliesState = {
  snapshot: GuestRepliesSnapshot | null;
  error: string | null;
  // False when the host has no Cleaning Scheduler properties yet, so the
  // snapshot is sample data.
  usingOwnProperties: boolean;
  settings: Record<string, AISettings>; // by property id
  // Unread guest messages in flagged ("Needs you") conversations.
  needsYouUnread: number;
  // The same, minus properties in quiet hours: what the sidebar dot and
  // tab title alert the host about.
  alertCount: number;
  // Re-reads the scheduler's properties (they may have changed) and the inbox.
  refresh: () => Promise<void>;
  saveSettings: (settings: AISettings) => Promise<void>;
};

const GuestRepliesContext = createContext<GuestRepliesState | null>(null);

export function useGuestReplies(): GuestRepliesState {
  const ctx = useContext(GuestRepliesContext);
  if (!ctx) throw new Error("useGuestReplies must be used inside GuestRepliesProvider");
  return ctx;
}

// Lighter hook for the sidebar and tab title, safe outside the provider.
export const useGuestAlertCount = () => useContext(GuestRepliesContext)?.alertCount ?? 0;
// False while AI Guest Replies can't run (lib/guest-replies/availability.ts):
// shown as Coming soon, with no setup steps.
export const useGuestRepliesLive = () => useContext(GuestRepliesContext)?.snapshot?.available !== false;

// "HH:MM" now falls within [from, to), wrapping past midnight (22:00–07:00).
function inQuietHours(s: AISettings, now: Date): boolean {
  const { enabled, from, to } = s.quietHours;
  if (!enabled || from === to) return false;
  const pad = (n: number) => String(n).padStart(2, "0");
  const t = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return from < to ? t >= from && t < to : t >= from || t < to;
}

const isNeedsYou = (c: Conversation) => c.flag !== null;

// Loads the guest inbox for the whole dashboard (so the sidebar can show
// a badge on any section) and keeps it current through the source's
// change notifications.
export function GuestRepliesProvider({ children }: { children: React.ReactNode }) {
  const [snapshot, setSnapshot] = useState<GuestRepliesSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<Record<string, AISettings>>({});
  const [usingOwnProperties, setUsingOwnProperties] = useState(true);
  const [clock, setClock] = useState(() => new Date());
  const properties = useRef<PropertyRef[]>([]);

  const reloadInbox = useCallback(async () => {
    try {
      setSnapshot(await guestRepliesSource.load(properties.current));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load guest messages.");
    }
  }, []);

  const refresh = useCallback(async () => {
    const { properties: scheduler } = await cleaningRepository.load().catch(() => ({ properties: [] }));
    properties.current = scheduler.map((p) => ({ id: p.id, name: p.name }));
    setUsingOwnProperties(scheduler.length > 0);
    await reloadInbox();
  }, [reloadInbox]);

  useEffect(() => {
    refresh();
    return guestRepliesSource.subscribe(reloadInbox);
  }, [refresh, reloadInbox]);

  // Settings for every property in the inbox, for quiet hours.
  const propertyIds = snapshot?.properties.map((p) => p.id).join(",") ?? "";
  useEffect(() => {
    if (!propertyIds) return;
    let cancelled = false;
    Promise.all(propertyIds.split(",").map((id) => guestRepliesRepository.loadSettings(id)))
      .then((rows) => {
        if (!cancelled) setSettings(Object.fromEntries(rows.map((s) => [s.propertyId, s])));
      })
      .catch(() => {
        // Quiet hours just aren't applied until the next load.
      });
    return () => {
      cancelled = true;
    };
  }, [propertyIds]);

  // Quiet hours start and end on the clock, so re-check every minute.
  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const saveSettings = useCallback(async (next: AISettings) => {
    await guestRepliesRepository.saveSettings(next);
    setSettings((prev) => ({ ...prev, [next.propertyId]: next }));
  }, []);

  const value = useMemo<GuestRepliesState>(() => {
    const flagged = (snapshot?.conversations ?? []).filter(isNeedsYou);
    const needsYouUnread = flagged.reduce((n, c) => n + c.unread, 0);
    const alertCount = flagged
      .filter((c) => !(settings[c.propertyId] && inQuietHours(settings[c.propertyId], clock)))
      .reduce((n, c) => n + c.unread, 0);
    return { snapshot, error, usingOwnProperties, settings, needsYouUnread, alertCount, refresh, saveSettings };
  }, [snapshot, error, usingOwnProperties, settings, clock, refresh, saveSettings]);

  return <GuestRepliesContext.Provider value={value}>{children}</GuestRepliesContext.Provider>;
}
