"use client";

import { useCallback, useEffect, useState } from "react";
import { Gauge } from "lucide-react";
import { formatDate } from "@/lib/cleaning/dates";
import { usageRepository, type MetricUsage, type UsageMetric } from "@/lib/billing/usage";
import { USAGE_METRICS, formatCount, usageResetDate } from "@/lib/billing/usageLimits";

// This month's usage of one tool. `refresh` after the tool has done
// something, or `set` it from a "limit reached" reply (which includes it).
export function useUsage(metric: UsageMetric) {
  const [usage, setUsage] = useState<MetricUsage | null>(null);
  const refresh = useCallback(
    () =>
      usageRepository
        .load()
        .then((all) => setUsage(all[metric]))
        .catch(() => {}),
    [metric]
  );
  useEffect(() => {
    refresh();
  }, [refresh]);
  return { usage, refresh, set: setUsage, limitReached: usage !== null && usage.remaining <= 0 };
}

// "1 Nov 2026"
export const resetLabel = () => formatDate(usageResetDate()).split(" ").slice(1).join(" ");

// "38 of 50 left this month", or a clear note once the limit's reached.
// Shown next to each limited tool's main button.
export default function UsageBadge({ usage, className = "" }: { usage: MetricUsage | null; className?: string }) {
  if (!usage) return null;
  const { noun } = USAGE_METRICS[usage.metric];
  if (usage.remaining <= 0) {
    return (
      <p role="status" className={`text-xs font-medium text-red-700 flex items-center gap-1.5 ${className}`}>
        <Gauge size={13} className="shrink-0" />
        You&apos;ve used all {noun(usage.limit)} this month. More on {resetLabel()}.
      </p>
    );
  }
  return (
    <p className={`text-xs text-gray-500 flex items-center gap-1.5 ${className}`}>
      <Gauge size={13} className="shrink-0" />
      {formatCount(usage.remaining)} of {noun(usage.limit)} left this month
    </p>
  );
}
