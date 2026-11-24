"use client";

import { demoApi } from "./api";
import { DEMO_USER, demoTables } from "./data";
import { createDemoSupabase } from "./supabase";

// Imported first by /demo/dashboard (dev only): from then on the page's
// Supabase client is the in-memory demo account, and its /api calls are
// answered in the browser by ./api.ts. It runs when this module loads,
// before any dashboard component mounts. Only ever on a /demo/ page.

if (typeof window !== "undefined" && window.location.pathname.startsWith("/demo/") && !window.__autobnbsDemoSupabase) {
  window.__autobnbsDemoSupabase = createDemoSupabase(demoTables(), DEMO_USER);

  const realFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, window.location.href);
    // The help chat answers from the public pages only, so the demo uses the real one.
    if (url.origin === window.location.origin && url.pathname.startsWith("/api/") && !url.pathname.startsWith("/api/help/")) return demoApi(url, init);
    return realFetch(input, init);
  };
}

export {};
