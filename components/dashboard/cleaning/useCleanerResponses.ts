"use client";

import { useEffect, useRef, useState } from "react";
import type { CleanerResponse } from "@/lib/cleaning/types";

const POLL_MS = 60_000;

export type ResponsesState = {
  responses: Record<string, CleanerResponse>;
  // Set when the server says Supabase isn't connected, so the UI can say why
  // no responses appear. Other failures keep the last good data quietly.
  notConfigured: boolean;
};

// Fetches the latest cleaner response for the given jobs: straight away,
// whenever the set of jobs changes, every 60 seconds while the page is
// open, and again when the tab comes back into view.
export function useCleanerResponses(jobIds: string[]): ResponsesState {
  const [state, setState] = useState<ResponsesState>({ responses: {}, notConfigured: false });
  // A stable key, so a re-render with the same jobs doesn't refetch.
  const key = [...jobIds].sort().join(",");
  const idsRef = useRef(jobIds);
  idsRef.current = jobIds;

  useEffect(() => {
    let cancelled = false;
    let controller: AbortController | null = null;

    const load = async () => {
      const ids = idsRef.current;
      if (ids.length === 0 || document.hidden) return;
      controller?.abort();
      controller = new AbortController();
      try {
        const res = await fetch("/api/cleaning/responses", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobIds: ids }),
          signal: controller.signal,
        });
        const json = await res.json().catch(() => null);
        if (cancelled) return;
        if (res.ok) {
          setState({ responses: json?.responses ?? {}, notConfigured: false });
        } else if (json?.code === "not_configured") {
          setState({ responses: {}, notConfigured: true });
        }
      } catch {
        // Network blip or aborted: keep showing what we had.
      }
    };

    load();
    const timer = window.setInterval(load, POLL_MS);
    const onVisible = () => {
      if (!document.hidden) load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      controller?.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [key]);

  return state;
}
