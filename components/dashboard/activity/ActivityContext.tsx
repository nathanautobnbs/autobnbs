"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { activityRepository, type ActivityItem } from "@/lib/activity/client";
import { loadOpenSuggestions, type OpenSuggestion } from "@/lib/cleaning/supabaseRepository";
import { onCleaningChanged } from "../cleaning/cleanEvents";

// The latest activity and the unread count, shared by the bell, the
// Overview and the Activity page. Checked every minute and when the tab
// comes back into view.

const LATEST = 10;
const POLL_MS = 60_000;

type ActivityState = {
  latest: ActivityItem[] | null;
  unread: number;
  error: string | null;
  refresh: () => Promise<void>;
  markRead: (id: number) => Promise<void>;
  markAllRead: () => Promise<void>;
  // Opens an item's link in the dashboard (see Dashboard's openLink).
  open: (item: ActivityItem) => void;
  openLink: (link: string) => void;
  // The suggested time an item is about, while the host still has to
  // accept or ignore it (the bell and Activity page show its buttons).
  suggestionFor: (item: ActivityItem) => OpenSuggestion | undefined;
};

// The clean an activity item is about: its link's ?clean=. Older items
// (before links named the clean) match a suggestion recorded at the same
// moment for the same property.
function matchSuggestion(item: ActivityItem, list: OpenSuggestion[]): OpenSuggestion | undefined {
  if (item.type !== "cleaning.suggested") return undefined;
  let clean: string | null = null;
  try {
    clean = new URL(item.link, "https://x").searchParams.get("clean");
  } catch {}
  if (clean) return list.find((s) => s.jobKey === clean);
  return list.find((s) => s.propertyId === item.propertyId && Math.abs(Date.parse(s.createdAt) - Date.parse(item.createdAt)) < 120_000);
}

const ActivityContext = createContext<ActivityState | null>(null);

export function useActivity(): ActivityState {
  const ctx = useContext(ActivityContext);
  if (!ctx) throw new Error("useActivity must be used inside ActivityProvider");
  return ctx;
}

export function ActivityProvider({ openLink, children }: { openLink: (link: string) => void; children: React.ReactNode }) {
  const [latest, setLatest] = useState<ActivityItem[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<OpenSuggestion[]>([]);

  const refresh = useCallback(async () => {
    try {
      const [items, count] = await Promise.all([activityRepository.list({ limit: LATEST }), activityRepository.unreadCount()]);
      setLatest(items);
      setUnread(count);
      setError(null);
      loadOpenSuggestions().then(setSuggestions, () => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load your activity.");
      setLatest((l) => l ?? []);
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    const stop = onCleaningChanged(refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      stop();
    };
  }, [refresh]);

  const markRead = useCallback(
    async (id: number) => {
      const now = new Date().toISOString();
      setLatest((l) => l?.map((a) => (a.id === id && !a.readAt ? { ...a, readAt: now } : a)) ?? l);
      await activityRepository.markRead(id).catch(() => {});
      await refresh();
    },
    [refresh]
  );

  const markAllRead = useCallback(async () => {
    const now = new Date().toISOString();
    setLatest((l) => l?.map((a) => (a.readAt ? a : { ...a, readAt: now })) ?? l);
    setUnread(0);
    await activityRepository.markAllRead().catch(() => {});
    await refresh();
  }, [refresh]);

  const suggestionFor = useCallback((item: ActivityItem) => matchSuggestion(item, suggestions), [suggestions]);

  const open = useCallback(
    (item: ActivityItem) => {
      if (!item.readAt) markRead(item.id);
      // An older suggestion item: open its clean all the same.
      const s = matchSuggestion(item, suggestions);
      openLink(s && !item.link.includes("clean=") ? `${item.link}&clean=${encodeURIComponent(s.jobKey)}` : item.link);
    },
    [markRead, openLink, suggestions]
  );

  const value = useMemo(
    () => ({ latest, unread, error, refresh, markRead, markAllRead, open, openLink, suggestionFor }),
    [latest, unread, error, refresh, markRead, markAllRead, open, openLink, suggestionFor]
  );
  return <ActivityContext.Provider value={value}>{children}</ActivityContext.Provider>;
}
