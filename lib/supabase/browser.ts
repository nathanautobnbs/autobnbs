"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requirePublicSupabaseConfig } from "./config";

declare global {
  interface Window {
    __autobnbsDemoSupabase?: SupabaseClient;
  }
}

// The signed-in host's Supabase client. createBrowserClient keeps one
// instance per page and stores the session in cookies, so the middleware
// and API routes see the same login.
export function browserSupabase(): SupabaseClient {
  // The made-up demo account (/demo/dashboard, dev only) swaps in an
  // in-memory stand-in; see lib/demo.
  if (typeof window !== "undefined" && window.__autobnbsDemoSupabase) return window.__autobnbsDemoSupabase;
  const { url, key } = requirePublicSupabaseConfig();
  return createBrowserClient(url, key);
}

// The signed-in user's id. Repositories filter by it as well as relying
// on RLS, so a query never depends on policies alone to be correct.
export async function currentUserId(): Promise<string> {
  const { data } = await browserSupabase().auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error("You've been logged out. Please log in again.");
  return id;
}

const PAGE_SIZE = 1000;

// Every row of a query, a page at a time: the API returns at most 1,000
// rows per request. `page` must apply .range(from, to) after a stable order.
export async function selectAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
  action: string
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const batch = check(await page(from, from + PAGE_SIZE - 1), action) as T[] | null;
    rows.push(...(batch ?? []));
    if (!batch || batch.length < PAGE_SIZE) return rows;
  }
}

// Supabase errors are plain objects, not Error instances; this turns one
// into something the dashboard's error banners can show.
export function check<T>(result: { data: T; error: { message: string } | null }, action: string): T {
  if (result.error) {
    console.error(`Supabase: ${action} failed:`, result.error.message);
    throw new Error(`Couldn't ${action}. Please try again.`);
  }
  return result.data;
}
