// Server-only: counts one host's report totals (lib/reports/types.ts
// PropertyStats) for a period, from the tables the tools already write.
// Uses the secret key, always filtered to the host's own rows.
//
// Periods are New Zealand days: `from` to `to` inclusive. Timestamps are
// compared against NZ midnight, so a month is the host's month.
//
// Where each number comes from:
//   nights, stays          booking_history (every booking the sync has seen,
//                          minus cancelled ones), or the live bookings
//                          before supabase/booking_history.sql is run
//   cleans, confirmations  cleaning_jobs
//   problems caught        cleaning_notices: unassigned_48h, declined, double_booking
//   AI answers, reply time guest_messages (sender 'ai', not test mode)
//   handed to the host     activity guest.needs_host
//   videos, optimisations  activity walkthrough.ready, listing.optimised
//   photos enhanced        report_events photo_enhanced
//   events nearby          Eventfinda's count within EVENTS_RADIUS_KM
//   payouts                none yet: Hospitable's API hasn't been checked for
//                          payout figures (see realPayouts below)
import { addDays } from "@/lib/cleaning/dates";
import { zonedMs } from "@/lib/cleaning/schedule";
import { supabaseRest } from "@/lib/cleaning/supabase";
import type { ISODate } from "@/lib/cleaning/types";
import { countEventfinda, EventfindaNotConfiguredError } from "@/lib/events/eventfinda/client";
import { locateNZ } from "@/lib/events/geocode";
import { deriveArea } from "@/lib/properties/labels";
import { EVENTS_RADIUS_KM, monthEnd, monthStart, type PropertyStats, type Report } from "./types";
import { TIME_SAVED_MINUTES } from "./timeSaved";

const NZ = "Pacific/Auckland";
const PAGE = 1000;
const MINUTE = 60_000;

const nzMidnight = (date: ISODate) => new Date(zonedMs(date, "00:00", NZ)).toISOString();
const enc = encodeURIComponent;

// Every row, a page at a time (PostgREST returns at most 1000).
async function all<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  for (let offset = 0; offset < 50 * PAGE; offset += PAGE) {
    const rows = (await (await supabaseRest(`${path}&limit=${PAGE}&offset=${offset}`, { method: "GET" })).json()) as T[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

export type ReportProperty = { id: string; name: string; address: string; area: string | null; nightlyRate: number | null; createdAt: string };

type PropertyRow = { id: string; name: string; address: string; area: string | null; average_nightly_rate?: number | string | null; created_at: string };

// The host's properties, with their nightly rate (before supabase/reports.sql
// is run the column doesn't exist: no rates then).
export async function reportProperties(userId: string): Promise<ReportProperty[]> {
  const base = `properties?user_id=eq.${userId}&order=created_at.asc&select=id,name,address,area,created_at`;
  let rows: PropertyRow[];
  try {
    rows = (await (await supabaseRest(`${base},average_nightly_rate`, { method: "GET" })).json()) as PropertyRow[];
  } catch {
    rows = (await (await supabaseRest(base, { method: "GET" })).json()) as PropertyRow[];
  }
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    address: r.address,
    area: r.area,
    nightlyRate: r.average_nightly_rate == null ? null : Number(r.average_nightly_rate),
    createdAt: r.created_at,
  }));
}

// Each night from `start` (inclusive) to `end` (exclusive) that falls in
// [from, to], added to `into`. A set, so two calendar entries covering the
// same night (a block Airbnb re-issued under a new UID) count it once.
function addNights(into: Set<ISODate>, start: ISODate, end: ISODate, from: ISODate, to: ISODate) {
  const lastNight = addDays(end, -1);
  for (let d = start > from ? start : from; d <= lastNight && d <= to; d = addDays(d, 1)) into.add(d);
}

type BookingRow = { property_id: string; uid: string; start_date: string; end_date: string; kind: string };

// The period's bookings from the history (cancelled ones left out), or from
// the live calendar if booking_history.sql hasn't been run.
async function periodBookings(u: string, from: ISODate, to: ISODate): Promise<BookingRow[]> {
  const range = `${u}&start_date=lte.${to}&end_date=gt.${from}&select=property_id,uid,start_date,end_date,kind`;
  try {
    return await all<BookingRow>(`booking_history?${range}&status=neq.cancelled&order=property_id.asc,uid.asc`);
  } catch {
    return all<BookingRow>(`bookings?${range}&order=id.asc`);
  }
}

const daysBetween = (from: ISODate, to: ISODate) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;

// Events near a property during the whole month (null if it can't be placed
// or Eventfinda isn't available).
async function eventsNear(p: ReportProperty, month: string): Promise<number | null> {
  const location = p.address.trim() || (p.area ?? "").trim() || deriveArea(p.address);
  if (!location) return null;
  try {
    const place = await locateNZ(location);
    if (!place) return null;
    return await countEventfinda({ centre: place, radiusKm: EVENTS_RADIUS_KM, from: monthStart(month), to: monthEnd(month) });
  } catch (err) {
    if (!(err instanceof EventfindaNotConfiguredError)) console.error("Reports: counting events failed:", err instanceof Error ? err.message : err);
    return null;
  }
}

// Real payouts per property for the period. Hospitable's API may give
// reservation financials, but it couldn't be checked (the Hospitable account
// isn't active), so nothing is read yet and income is only ever an estimate
// from the host's nightly rate. When it's confirmed, return the payouts
// (NZD) for Hospitable-linked properties here.
async function realPayouts(): Promise<Record<string, number>> {
  return {};
}

export async function computeReport(
  userId: string,
  month: string,
  opts: { to?: ISODate; live?: boolean; today: ISODate; properties?: ReportProperty[] }
): Promise<Report> {
  const from = monthStart(month);
  const to = opts.to ?? monthEnd(month);
  const fromTs = enc(nzMidnight(from));
  const toTs = enc(nzMidnight(addDays(to, 1)));
  const u = `user_id=eq.${userId}`;

  // Properties that existed by the end of the period.
  const endTs = nzMidnight(addDays(to, 1));
  const properties = (opts.properties ?? (await reportProperties(userId))).filter((p) => p.createdAt < endTs);
  const stats = new Map<string, PropertyStats>();
  for (const p of properties) {
    stats.set(p.id, {
      propertyId: p.id,
      name: p.name,
      days: daysBetween(from, to),
      nightsBooked: 0,
      nightsBlocked: 0,
      stays: 0,
      stayNights: 0,
      cleansCompleted: 0,
      cleansSent: 0,
      cleansConfirmed: 0,
      confirmMinutes: 0,
      confirmTimed: 0,
      noCleaner: 0,
      declines: 0,
      doubleBookings: 0,
      aiAnswered: 0,
      aiReplyMinutes: 0,
      aiReplyTimed: 0,
      handedToHost: 0,
      photosEnhanced: 0,
      videosMade: 0,
      listingOptimisations: 0,
      eventsNearby: null,
      nightlyRate: p.nightlyRate,
      payout: null,
    });
  }
  const of = (propertyId: string | null | undefined) => (propertyId ? stats.get(propertyId) : undefined);
  if (stats.size === 0) return { month, from, to, live: !!opts.live, properties: [], rates: { ...TIME_SAVED_MINUTES } };

  const [bookings, jobs, notices, activity, photos, events, payouts] = await Promise.all([
    periodBookings(u, from, to),
    all<{ property_id: string; date: string; sent_at: string | null; confirm_status: string | null; responded_at: string | null }>(
      `cleaning_jobs?${u}&status=eq.scheduled&date=gte.${from}&date=lte.${to}&select=property_id,date,sent_at,confirm_status,responded_at&order=id.asc`
    ),
    all<{ property_id: string | null; kind: string }>(
      `cleaning_notices?${u}&audience=eq.host&kind=in.(unassigned_48h,declined,double_booking)&created_at=gte.${fromTs}&created_at=lt.${toTs}&select=property_id,kind&order=id.asc`
    ),
    all<{ property_id: string | null; type: string }>(
      `activity?${u}&type=in.(guest.needs_host,walkthrough.ready,listing.optimised)&created_at=gte.${fromTs}&created_at=lt.${toTs}&select=property_id,type&order=id.asc`
    ),
    all<{ property_id: string }>(
      `report_events?${u}&kind=eq.photo_enhanced&created_at=gte.${fromTs}&created_at=lt.${toTs}&select=property_id&order=id.asc`
    ).catch(() => [] as { property_id: string }[]), // before reports.sql is run
    Promise.all(properties.map(async (p) => [p.id, await eventsNear(p, month)] as const)),
    realPayouts(),
  ]);

  const booked = new Map<string, Set<ISODate>>();
  const blocked = new Map<string, Set<ISODate>>();
  const nightsOf = (m: Map<string, Set<ISODate>>, id: string) => m.get(id) ?? m.set(id, new Set()).get(id)!;
  for (const b of bookings) {
    const s = of(b.property_id);
    if (!s) continue;
    if (b.kind === "reserved") {
      addNights(nightsOf(booked, b.property_id), b.start_date, b.end_date, from, to);
      if (b.start_date >= from && b.start_date <= to) {
        s.stays++;
        s.stayNights += daysBetween(b.start_date, b.end_date) - 1;
      }
    } else addNights(nightsOf(blocked, b.property_id), b.start_date, b.end_date, from, to);
  }
  for (const s of Array.from(stats.values())) {
    const nights = booked.get(s.propertyId) ?? new Set<ISODate>();
    s.nightsBooked = nights.size;
    // A night that's both booked and blocked is a booked night.
    s.nightsBlocked = Array.from(blocked.get(s.propertyId) ?? []).filter((d) => !nights.has(d)).length;
  }

  for (const j of jobs) {
    const s = of(j.property_id);
    if (!s) continue;
    if (j.date < opts.today) s.cleansCompleted++;
    if (j.confirm_status) s.cleansSent++;
    if (j.confirm_status === "confirmed") {
      s.cleansConfirmed++;
      const wait = j.sent_at && j.responded_at ? Date.parse(j.responded_at) - Date.parse(j.sent_at) : NaN;
      if (Number.isFinite(wait) && wait >= 0) {
        s.confirmMinutes += wait / MINUTE;
        s.confirmTimed++;
      }
    }
  }

  for (const n of notices) {
    const s = of(n.property_id);
    if (!s) continue;
    if (n.kind === "unassigned_48h") s.noCleaner++;
    else if (n.kind === "declined") s.declines++;
    else if (n.kind === "double_booking") s.doubleBookings++;
  }

  for (const a of activity) {
    const s = of(a.property_id);
    if (!s) continue;
    if (a.type === "guest.needs_host") s.handedToHost++;
    else if (a.type === "walkthrough.ready") s.videosMade++;
    else if (a.type === "listing.optimised") s.listingOptimisations++;
  }

  for (const p of photos) {
    const s = of(p.property_id);
    if (s) s.photosEnhanced++;
  }

  for (const [id, count] of events) {
    const s = of(id);
    if (s) s.eventsNearby = count;
  }
  for (const [id, amount] of Object.entries(payouts)) {
    const s = of(id);
    if (s) s.payout = amount;
  }

  await countGuestReplies(u, fromTs, toTs, from, of);

  return { month, from, to, live: !!opts.live, properties: Array.from(stats.values()), rates: { ...TIME_SAVED_MINUTES } };
}

// AI replies sent to guests in the period, and how long after the guest's
// message each one went. The guest's message can be from just before the
// period, so messages from two days earlier are read too.
async function countGuestReplies(
  u: string,
  fromTs: string,
  toTs: string,
  from: ISODate,
  of: (id: string | null | undefined) => PropertyStats | undefined
) {
  const earlier = enc(nzMidnight(addDays(from, -2)));
  const messages = await all<{ conversation_id: string; sender: string; sent_at: string }>(
    `guest_messages?${u}&test_mode=eq.false&sender=in.(guest,ai)&sent_at=gte.${earlier}&sent_at=lt.${toTs}&select=conversation_id,sender,sent_at&order=sent_at.asc`
  ).catch(() => []); // before guest_replies.sql is run
  if (messages.length === 0) return;
  const conversations = await all<{ id: string; property_id: string }>(`guest_conversations?${u}&select=id,property_id&order=id.asc`);
  const propertyOf = new Map(conversations.map((c) => [c.id, c.property_id]));
  const start = Date.parse(decodeURIComponent(fromTs));
  // The guest message each conversation is waiting on.
  const waiting = new Map<string, number>();
  for (const m of messages) {
    const at = Date.parse(m.sent_at);
    if (m.sender === "guest") {
      if (!waiting.has(m.conversation_id)) waiting.set(m.conversation_id, at);
      continue;
    }
    const asked = waiting.get(m.conversation_id);
    waiting.delete(m.conversation_id);
    if (at < start) continue;
    const s = of(propertyOf.get(m.conversation_id));
    if (!s) continue;
    s.aiAnswered++;
    if (asked !== undefined && at >= asked) {
      s.aiReplyMinutes += (at - asked) / MINUTE;
      s.aiReplyTimed++;
    }
  }
}
