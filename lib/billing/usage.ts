import { addDays, todayISO } from "@/lib/cleaning/dates";
import type { ISODate } from "@/lib/cleaning/types";
import { browserSupabase, check, currentUserId } from "@/lib/supabase/browser";
import { HOST_TOOLS_PLAN } from "./plans";

// "2026-10": usage is counted per calendar month and resets on the 1st.
export type UsageMonth = string;

export function currentUsageMonth(): UsageMonth {
  return todayISO().slice(0, 7);
}

// The 1st of next month in the host's local time: when usage resets (and,
// for now, the dummy billing date).
export function firstOfNextMonth(): ISODate {
  const today = todayISO();
  const [y, m, d] = today.split("-").map(Number);
  const monthLength = new Date(y, m, 0).getDate();
  return addDays(today, monthLength - d + 1);
}

export type WalkthroughUsage = {
  month: UsageMonth;
  used: number;
  limit: number;
  remaining: number;
};

// Walkthrough videos made this month, for the whole account. Same shape as
// the Cleaning Scheduler's repository. The Supabase implementation reads
// the walkthrough_usage table; /api/walkthrough/generate is what counts a
// video and enforces the cap, so hosts can't reset their own usage.
export interface UsageRepository {
  loadWalkthroughUsage(month?: UsageMonth): Promise<WalkthroughUsage>;
  // Call once a video has started generating. Returns the updated usage.
  recordWalkthroughVideo(month?: UsageMonth): Promise<WalkthroughUsage>;
}

// Where usage was counted before accounts (per browser). No longer read:
// it's not imported, since the server keeps the real count now.
const KEY = "autobnbs.billing.walkthroughUsage";

function read(): Record<UsageMonth, number> {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Record<UsageMonth, number>) : {};
  } catch {
    return {};
  }
}

function write(rows: Record<UsageMonth, number>): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(rows));
  } catch {
    throw new Error("Couldn't save — your browser is blocking local storage for this site.");
  }
}

function toUsage(month: UsageMonth, used: number): WalkthroughUsage {
  const limit = HOST_TOOLS_PLAN.walkthroughVideosPerMonth;
  return { month, used, limit, remaining: Math.max(0, limit - used) };
}

export const localStorageUsageRepository: UsageRepository = {
  async loadWalkthroughUsage(month = currentUsageMonth()) {
    return toUsage(month, read()[month] ?? 0);
  },

  async recordWalkthroughVideo(month = currentUsageMonth()) {
    const rows = read();
    const used = rows[month] ?? 0;
    if (used >= HOST_TOOLS_PLAN.walkthroughVideosPerMonth) {
      throw new Error("You've used all your walkthrough videos for this month.");
    }
    write({ ...rows, [month]: used + 1 });
    return toUsage(month, used + 1);
  },
};

export const supabaseUsageRepository: UsageRepository = {
  async loadWalkthroughUsage(month = currentUsageMonth()) {
    const userId = await currentUserId();
    const row = check(
      await browserSupabase().from("walkthrough_usage").select("used").eq("user_id", userId).eq("month", month).maybeSingle(),
      "load your walkthrough usage"
    ) as { used: number } | null;
    return toUsage(month, row?.used ?? 0);
  },

  // The generate route has already counted it; this just reads it back.
  async recordWalkthroughVideo(month = currentUsageMonth()) {
    return supabaseUsageRepository.loadWalkthroughUsage(month);
  },
};

export const usageRepository: UsageRepository = supabaseUsageRepository;
