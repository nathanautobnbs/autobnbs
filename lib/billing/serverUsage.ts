// Server-only: counts Walkthrough Builder videos against the monthly cap,
// using the secret key (walkthrough_usage can't be written by hosts).

import { supabaseRest } from "@/lib/cleaning/supabase";
import { HOST_TOOLS_PLAN } from "./plans";
import type { UsageMonth } from "./usage";

const HOUR_MS = 60 * 60 * 1000;
const utcMonth = (ms: number) => new Date(ms).toISOString().slice(0, 7);

// Usage is counted in the host's own calendar month, which the browser
// sends. It's only accepted if it's the current month somewhere on Earth
// (UTC-12 to UTC+14), so it can't be used to dodge the cap.
export function usageMonthFor(clientMonth: unknown, now = Date.now()): UsageMonth {
  const allowed = [utcMonth(now - 12 * HOUR_MS), utcMonth(now + 14 * HOUR_MS)];
  return typeof clientMonth === "string" && allowed.includes(clientMonth) ? clientMonth : utcMonth(now);
}

// Takes one video from the month's allowance. Returns the new count, or
// null if the cap has been reached.
export async function takeWalkthroughVideo(userId: string, month: UsageMonth): Promise<number | null> {
  const res = await supabaseRest("rpc/take_walkthrough_video", {
    method: "POST",
    body: JSON.stringify({ p_user_id: userId, p_month: month, p_limit: HOST_TOOLS_PLAN.walkthroughVideosPerMonth }),
  });
  return (await res.json()) as number | null;
}

export async function refundWalkthroughVideo(userId: string, month: UsageMonth): Promise<void> {
  await supabaseRest("rpc/refund_walkthrough_video", {
    method: "POST",
    body: JSON.stringify({ p_user_id: userId, p_month: month }),
  });
}
