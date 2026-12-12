"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { activityRepository, type ActivityItem } from "@/lib/activity/client";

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
};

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

  const refresh = useCallback(async () => {
    try {
      const [items, count] = await Promise.all([activityRepository.list({ limit: LATEST }), activityRepository.unreadCount()]);
      setLatest(items);
      setUnread(count);
      setError(null);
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
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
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

  const open = useCallback(
    (item: ActivityItem) => {
      if (!item.readAt) markRead(item.id);
      openLink(item.link);
    },
    [markRead, openLink]
  );

  const value = useMemo(() => ({ latest, unread, error, refresh, markRead, markAllRead, open }), [latest, unread, error, refresh, markRead, markAllRead, open]);
  return <ActivityContext.Provider value={value}>{children}</ActivityContext.Provider>;
}
