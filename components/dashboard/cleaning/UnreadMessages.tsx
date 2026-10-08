"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { cleaningRepository as repo } from "@/lib/cleaning/repository";
import type { UnreadSummary } from "@/lib/cleaning/types";

const POLL_MS = 15_000;

type UnreadState = {
  unread: Record<string, UnreadSummary>; // by job id
  total: number;
  refresh: () => Promise<void>;
};

const UnreadContext = createContext<UnreadState>({ unread: {}, total: 0, refresh: async () => {} });

export const useUnreadMessages = () => useContext(UnreadContext);

// Polls for unread cleaner messages every 15 seconds for as long as the
// dashboard is open — on any section, and even in a background tab, since
// the tab title's "(2)" is what catches the host's eye there.
//
// Only jobs the cleaner has been emailed about can have messages, so it
// asks about jobs that were sent or have a chat (read fresh from storage
// each time, so new sends are picked up without a reload).
export function UnreadMessagesProvider({ children }: { children: React.ReactNode }) {
  const [unread, setUnread] = useState<Record<string, UnreadSummary>>({});
  const inFlight = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    const { statuses } = await repo.load();
    const jobIds = Object.values(statuses)
      .filter((s) => s.sentAt || s.chatAt)
      .map((s) => s.jobId);
    if (jobIds.length === 0) {
      setUnread({});
      return;
    }
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    try {
      const res = await fetch("/api/cleaning/messages/unread", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobIds: jobIds.slice(-500) }),
        signal: controller.signal,
      });
      if (!res.ok) return; // not configured, rate limited, etc.: keep what we had
      const json = await res.json();
      setUnread(json.unread ?? {});
    } catch {
      // Network blip or superseded by a newer refresh.
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, POLL_MS);
    return () => {
      window.clearInterval(timer);
      inFlight.current?.abort();
    };
  }, [refresh]);

  const value = useMemo(
    () => ({ unread, total: Object.values(unread).reduce((n, u) => n + u.count, 0), refresh }),
    [unread, refresh]
  );

  return <UnreadContext.Provider value={value}>{children}</UnreadContext.Provider>;
}

// "(2) Dashboard"-style tab title while there are unread messages.
export function useUnreadTitle(total: number) {
  const baseTitle = useRef<string | null>(null);
  useEffect(() => {
    if (baseTitle.current === null) baseTitle.current = document.title.replace(/^\(\d+\)\s*/, "");
    document.title = total > 0 ? `(${total}) ${baseTitle.current}` : baseTitle.current;
  }, [total]);
  useEffect(
    () => () => {
      if (baseTitle.current !== null) document.title = baseTitle.current;
    },
    []
  );
}
