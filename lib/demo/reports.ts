"use client";

import { DEMO_PROPERTIES } from "./data";
import { TIME_SAVED_MINUTES } from "@/lib/reports/timeSaved";
import { monthEnd, monthOf, monthStart, previousMonth, type PropertyStats, type Report, type ReportsResponse } from "@/lib/reports/types";

// Made-up reports for the demo's Reports page: six saved months and this
// month so far, for the three demo properties. Deterministic (the same
// numbers on every load), busier in the summer months like a real
// Kāpiti/Wellington host. Nothing here is real.

// Average nightly rates the demo host has set (changes kept until reload).
export const demoNightlyRates: Record<string, number | null> = { "demo-bach": 220, "demo-studio": 165, "demo-cottage": 190 };

const PROFILE: Record<string, { base: number; stay: number; events: number; aiShare: number }> = {
  "demo-bach": { base: 0.62, stay: 3.4, events: 38, aiShare: 1.1 },
  "demo-studio": { base: 0.74, stay: 2.2, events: 410, aiShare: 1.4 },
  "demo-cottage": { base: 0.55, stay: 4.1, events: 31, aiShare: 0.9 },
};

// NZ summer and holidays are busiest.
const SEASON = [1.25, 1.2, 1.05, 0.95, 0.8, 0.75, 0.85, 0.8, 0.85, 0.95, 1.0, 1.15];

// A small seeded random number generator, so the demo is the same each time.
function random(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

function stats(propertyId: string, name: string, month: string, days: number, monthDays: number): PropertyStats {
  const p = PROFILE[propertyId];
  const r = random(`${propertyId}:${month}`);
  const m = Number(month.slice(5, 7)) - 1;
  const occupancy = Math.min(0.97, p.base * SEASON[m] * (0.9 + r() * 0.2));
  const blocked = r() < 0.3 ? Math.round(r() * 3) : 0;
  const nightsBooked = Math.round((days - blocked) * occupancy);
  const averageStay = p.stay * (0.85 + r() * 0.3);
  const stays = Math.max(nightsBooked > 0 ? 1 : 0, Math.round(nightsBooked / averageStay));
  const cleans = Math.max(0, stays - (r() < 0.4 ? 1 : 0));
  const sent = cleans;
  const confirmed = Math.max(0, sent - (r() < 0.35 ? 1 : 0) - (r() < 0.1 ? 1 : 0));
  const declines = sent - confirmed > 0 && r() < 0.7 ? 1 : 0;
  const aiAnswered = Math.round(stays * p.aiShare * (2.2 + r() * 1.6));
  const aiReplyTimed = aiAnswered;
  const photos = r() < 0.35 ? Math.round(6 + r() * 18) : 0;
  return {
    propertyId,
    name,
    days,
    nightsBooked,
    nightsBlocked: blocked,
    stays,
    stayNights: Math.round(stays * averageStay),
    cleansCompleted: cleans,
    cleansSent: sent,
    cleansConfirmed: confirmed,
    confirmMinutes: confirmed * (35 + r() * 140),
    confirmTimed: confirmed,
    noCleaner: r() < 0.12 ? 1 : 0,
    declines,
    doubleBookings: r() < 0.05 ? 1 : 0,
    aiAnswered,
    aiReplyMinutes: aiReplyTimed * (1 + r() * 1.5),
    aiReplyTimed,
    handedToHost: Math.round(aiAnswered * (0.06 + r() * 0.08)),
    photosEnhanced: photos,
    videosMade: r() < 0.18 ? 1 : 0,
    listingOptimisations: r() < 0.3 ? 1 : 0,
    // The whole month's events, whichever part of it has passed.
    eventsNearby: Math.round(p.events * SEASON[m] * (0.85 + r() * 0.3) * (monthDays / 30)),
    nightlyRate: demoNightlyRates[propertyId] ?? null,
    payout: null,
  };
}

function report(month: string, to: string, live: boolean): Report {
  const days = Number(to.slice(8, 10));
  const monthDays = Number(monthEnd(month).slice(8, 10));
  return {
    month,
    from: monthStart(month),
    to,
    live,
    properties: DEMO_PROPERTIES.map((p) => stats(p.id, p.name, month, days, monthDays)),
    rates: { ...TIME_SAVED_MINUTES },
    ...(live ? {} : { savedAt: `${nextMonthStart(month)}T01:20:00+13:00` }),
  };
}

function nextMonthStart(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}

const nzToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(new Date());

export function demoReports(): ReportsResponse {
  const today = nzToday();
  const current = monthOf(today);
  const saved: Report[] = [];
  let month = current;
  for (let i = 0; i < 6; i++) {
    month = previousMonth(month);
    saved.push(report(month, monthEnd(month), false));
  }
  return { live: report(current, today, true), saved };
}
