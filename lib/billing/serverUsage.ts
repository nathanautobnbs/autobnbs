// Server-only: counts usage against the monthly limits, using the secret
// key (hosts can read usage_counters but not write it). See
// supabase/usage.sql.
//
// The pattern in each route: take() the units before the expensive call,
// so two requests at once can't both get past the limit, then refund()
// them if the call fails. Only work that succeeded stays counted.

import { NextResponse } from "next/server";
import { supabaseRest } from "@/lib/cleaning/supabase";
import { formatDate } from "@/lib/cleaning/dates";
import {
  USAGE_METRICS,
  formatCount,
  limitReachedMessage,
  limitUnits,
  toMetricUsage,
  usageMonth,
  usageResetDate,
  type UsageMetric,
} from "./usageLimits";

export type UsageTicket = { userId: string; month: string; metric: UsageMetric; units: number };

// Takes `units` from this month's allowance. Returns a ticket to refund
// with, or the 403 to send back if they don't fit.
export async function takeUsage(
  userId: string,
  metric: UsageMetric,
  units = 1
): Promise<{ ticket: UsageTicket } | { error: NextResponse }> {
  const month = usageMonth();
  const res = await supabaseRest("rpc/take_usage", {
    method: "POST",
    body: JSON.stringify({ p_user_id: userId, p_month: month, p_metric: metric, p_amount: units, p_limit: limitUnits(metric) }),
  });
  const used = (await res.json()) as number | null;
  if (used !== null) return { ticket: { userId, month, metric, units } };
  return { error: await limitResponse(userId, month, metric, units) };
}

// Gives a ticket's units back (or some of them, e.g. the Listing Optimiser
// sections that failed). Never throws: a failed refund is logged, and the
// host keeps what they'd lose rather than seeing an error.
export async function refundUsage(ticket: UsageTicket, units = ticket.units): Promise<void> {
  if (units <= 0) return;
  try {
    await supabaseRest("rpc/refund_usage", {
      method: "POST",
      body: JSON.stringify({ p_user_id: ticket.userId, p_month: ticket.month, p_metric: ticket.metric, p_amount: units }),
    });
  } catch (err) {
    console.error(`Refunding ${units} ${ticket.metric} usage failed:`, err);
  }
}

async function usedUnits(userId: string, month: string, metric: UsageMetric): Promise<number> {
  const res = await supabaseRest(
    `usage_counters?user_id=eq.${userId}&month=eq.${month}&metric=eq.${metric}&select=used`,
    { method: "GET" }
  );
  return ((await res.json()) as { used: number }[])[0]?.used ?? 0;
}

// The "limit reached" reply, with how much is left when it's not quite
// zero (a full Listing optimisation with only a fifth left).
async function limitResponse(userId: string, month: string, metric: UsageMetric, units: number): Promise<NextResponse> {
  // "1 Nov 2026" (formatDate without the weekday).
  const reset = formatDate(usageResetDate()).split(" ").slice(1).join(" ");
  const usage = toMetricUsage(metric, await usedUnits(userId, month, metric).catch(() => limitUnits(metric)));
  const { noun, unitsPer } = USAGE_METRICS[metric];
  const error =
    usage.remaining > 0
      ? `This needs ${noun(units / unitsPer)}, but you have ${formatCount(usage.remaining)} left this month. It resets on ${reset}.`
      : limitReachedMessage(metric, reset);
  return NextResponse.json({ error, code: "usage_limit", metric, usage }, { status: 403 });
}

// Walkthrough jobs: who started each video, so its status routes can check
// ownership and refund a failed one.
// propertyId: the property the video is for (checked to be the host's).
export async function recordWalkthroughJob(ticket: UsageTicket, taskId: string, propertyId: string): Promise<void> {
  await supabaseRest("walkthrough_jobs", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ task_id: taskId, user_id: ticket.userId, month: ticket.month, property_id: propertyId }),
  });
}

export async function ownsWalkthroughJob(userId: string, taskId: string): Promise<boolean> {
  const res = await supabaseRest(
    `walkthrough_jobs?task_id=eq.${encodeURIComponent(taskId)}&user_id=eq.${userId}&select=task_id`,
    { method: "GET" }
  );
  return ((await res.json()) as unknown[]).length > 0;
}

// Records how a video finished; a failed one gets its count back (once).
// Returns true if this call refunded it.
export async function finishWalkthroughJob(userId: string, taskId: string, status: "succeeded" | "failed"): Promise<boolean> {
  const res = await supabaseRest("rpc/finish_walkthrough_job", {
    method: "POST",
    body: JSON.stringify({ p_task_id: taskId, p_user_id: userId, p_status: status }),
  });
  return (await res.json()) === true;
}
