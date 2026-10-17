import { browserSupabase, check, currentUserId } from "@/lib/supabase/browser";
import {
  USAGE_METRIC_IDS,
  toMetricUsage,
  usageMonth,
  type MetricUsage,
  type UsageMetric,
} from "./usageLimits";

export type { MetricUsage, UsageMetric } from "./usageLimits";

export type AllUsage = Record<UsageMetric, MetricUsage>;

// This month's usage of every limited tool, for the whole account. Read-only
// here: the API routes count usage and enforce the limits (see
// lib/billing/serverUsage.ts), so hosts can't reset their own usage.
export interface UsageRepository {
  load(): Promise<AllUsage>;
}

export const supabaseUsageRepository: UsageRepository = {
  async load() {
    const userId = await currentUserId();
    const rows = check(
      await browserSupabase()
        .from("usage_counters")
        .select("metric, used")
        .eq("user_id", userId)
        .eq("month", usageMonth()),
      "load your usage"
    ) as { metric: UsageMetric; used: number }[];
    const used = new Map(rows.map((r) => [r.metric, r.used]));
    return Object.fromEntries(USAGE_METRIC_IDS.map((m) => [m, toMetricUsage(m, used.get(m) ?? 0)])) as AllUsage;
  },
};

export const usageRepository: UsageRepository = supabaseUsageRepository;
