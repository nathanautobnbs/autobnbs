// The monthly usage limits, shared by the API routes that enforce them and
// the dashboard that shows what's left. Numbers come from plans.ts.

import type { ISODate } from "@/lib/cleaning/types";
import { HOST_TOOLS_PLAN } from "./plans";

export type UsageMetric = "walkthrough" | "ai_enhance" | "listing" | "emails";

// Listing Optimiser usage is counted per section; a full optimisation is
// all of them.
export const LISTING_SECTIONS_PER_OPTIMISATION = 5;

type MetricInfo = {
  label: string;
  // The limit as the host sees it ("50 optimisations").
  limit: number;
  // Stored units per one of those (usage_counters.used is whole units).
  unitsPer: number;
  // "3 videos", "1 AI enhance"…
  noun: (n: number) => string;
};

const plural = (one: string, many: string) => (n: number) => `${formatCount(n)} ${n === 1 ? one : many}`;

export const USAGE_METRICS: Record<UsageMetric, MetricInfo> = {
  walkthrough: {
    label: "Walkthrough videos",
    limit: HOST_TOOLS_PLAN.walkthroughVideosPerMonth,
    unitsPer: 1,
    noun: plural("video", "videos"),
  },
  ai_enhance: {
    label: "AI enhances",
    limit: HOST_TOOLS_PLAN.aiEnhancesPerMonth,
    unitsPer: 1,
    noun: plural("AI enhance", "AI enhances"),
  },
  listing: {
    label: "Listing optimisations",
    limit: HOST_TOOLS_PLAN.listingOptimisationsPerMonth,
    unitsPer: LISTING_SECTIONS_PER_OPTIMISATION,
    noun: plural("optimisation", "optimisations"),
  },
  emails: {
    label: "Cleaning emails",
    limit: HOST_TOOLS_PLAN.cleaningEmailsPerMonth,
    unitsPer: 1,
    noun: plural("email", "emails"),
  },
};

export const USAGE_METRIC_IDS = Object.keys(USAGE_METRICS) as UsageMetric[];

// 12, 12.4 (listing optimisations can be fifths).
export function formatCount(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export const limitUnits = (metric: UsageMetric) => USAGE_METRICS[metric].limit * USAGE_METRICS[metric].unitsPer;

const NZ = "Pacific/Auckland";

// Today in New Zealand, as YYYY-MM-DD.
function nzToday(now = new Date()): ISODate {
  return new Intl.DateTimeFormat("en-CA", { timeZone: NZ }).format(now);
}

// The usage month: the current calendar month in New Zealand, "2026-10".
export function usageMonth(now = new Date()): string {
  return nzToday(now).slice(0, 7);
}

// The 1st of next month (NZ), when usage resets.
export function usageResetDate(now = new Date()): ISODate {
  const [y, m] = nzToday(now).split("-").map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}

export type MetricUsage = {
  metric: UsageMetric;
  // In the host's terms: videos, enhances, optimisations, emails.
  used: number;
  limit: number;
  remaining: number;
};

export function toMetricUsage(metric: UsageMetric, usedUnits: number): MetricUsage {
  const { limit, unitsPer } = USAGE_METRICS[metric];
  const used = Math.min(limit, usedUnits / unitsPer);
  return { metric, used, limit, remaining: Math.max(0, limit - used) };
}

// "You've used all 100 AI enhances for this month. They reset on 1 November."
export function limitReachedMessage(metric: UsageMetric, resetLabel: string): string {
  const { limit, noun } = USAGE_METRICS[metric];
  return `You've used all ${noun(limit)} for this month. They reset on ${resetLabel}.`;
}
