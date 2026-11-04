import { addDays, daysBetween } from "@/lib/cleaning/dates";
import type { ISODate } from "@/lib/cleaning/types";
import type { EventCategory, EventSize, LocalEvent } from "../types";

// Eventfinda's event shape, the fields we ask for (see ./client.ts).
export type EventfindaSession = { datetime_start: string; datetime_end: string | null; is_cancelled: boolean };
export type EventfindaEvent = {
  id: number;
  url: string;
  name: string;
  datetime_start: string; // "2026-01-20 18:30:00", NZ time
  datetime_end: string | null;
  location_summary?: string;
  is_featured?: boolean;
  is_cancelled?: boolean;
  point?: { lat: number; lng: number } | null;
  location?: { name?: string; summary?: string; point?: { lat: number; lng: number } | null } | null;
  category?: { id: number; name: string; parent_id: number | null } | null;
  sessions?: { "@attributes"?: { count: number }; sessions?: EventfindaSession[] } | null;
};

// Eventfinda's categories (GET /v2/categories) onto ours. Specific ones
// first, then by parent; the tree is two levels deep.
const BY_ID: Record<number, EventCategory> = {
  28: "festivals", // Music festivals
  30: "festivals", // Festivals
  31: "festivals", // Food, gourmet & wine
  73: "festivals", // A&P shows & field days
  313: "festivals", // Film festivals
  166: "conferences", // Public talks
  192: "conferences", // Lifestyle shows & expos
  270: "conferences", // Business & professional
  194: "markets", // Markets & fairs
};
const BY_PARENT: Record<number, EventCategory> = {
  6: "concerts", // Concerts & gig guide
  1: "arts", // Performing arts
  11: "arts", // Exhibitions
  7: "sports", // Sports & outdoors
  3: "community", // Workshops, conferences & classes
  190: "community", // Festivals & lifestyle
};

export function mapCategory(category: EventfindaEvent["category"]): EventCategory {
  if (!category) return "community";
  return BY_ID[category.id] ?? BY_PARENT[category.id] ?? (category.parent_id != null ? BY_PARENT[category.parent_id] : undefined) ?? "community";
}

// Size, estimated: Eventfinda has no attendance or capacity figures, so
// this goes by the type of event and the venue's name. Good enough to tell
// a stadium match from a pub quiz. (Not Eventfinda's "featured" flag: a
// third of listings have it, so it says nothing about the crowd.)
const BASE_SIZE: Partial<Record<number, EventSize>> = { 28: "large", 73: "large", 30: "medium", 313: "medium", 192: "medium" };
// Always small, whatever the venue: regular nights at bars and pubs.
const ALWAYS_SMALL = new Set([29, 284, 285]); // quiz & karaoke, bar DJs, open mic
const LARGE_VENUE = /\b(stadium|arena|showgrounds?|racecourse|raceway|velodrome|convention|t[aā]kina|events? cent(re|er)|expo cent(re|er))\b/i;
// Venues that seat 1,000 or more. Not "theatre" on its own: most are small.
const MEDIUM_VENUE =
  /\b(opera house|st\.? james|michael fowler|town hall|civic theatre|theatre royal|regent theatre|aotea|asb theatre|bruce mason|auditorium|cathedral|te papa|waterfront)\b/i;
export function estimateSize(event: Pick<EventfindaEvent, "category" | "location">): EventSize {
  const id = event.category?.id;
  if (id != null && ALWAYS_SMALL.has(id)) return "small";
  let size: EventSize = (id != null ? BASE_SIZE[id] : undefined) ?? "small";
  const venue = `${event.location?.name ?? ""} ${event.location?.summary ?? ""}`;
  if (LARGE_VENUE.test(venue)) size = "large";
  else if (MEDIUM_VENUE.test(venue) && size === "small") size = "medium";
  return size;
}

// Longer than this (one long session, or sessions on this many days within
// the range) is an ongoing run, like an exhibition or a season, rather
// than a dated event, so it doesn't mark any one day as busy.
const ONGOING_DAYS = 14;
const EXHIBITIONS = 11;

const day = (datetime: string | null | undefined): ISODate | null =>
  datetime && /^\d{4}-\d{2}-\d{2}/.test(datetime) ? datetime.slice(0, 10) : null;

// The days an event runs within [from, to], from its sessions (or its own
// start and end when it has none listed).
function daysInRange(event: EventfindaEvent, from: ISODate, to: ISODate): { days: ISODate[]; start: ISODate; end: ISODate } | null {
  const listed = event.sessions?.sessions ?? [];
  const sessions: { start: ISODate; end: ISODate }[] = [];
  for (const s of listed.length ? listed : [{ datetime_start: event.datetime_start, datetime_end: event.datetime_end, is_cancelled: false }]) {
    if (s.is_cancelled) continue;
    const start = day(s.datetime_start);
    if (!start) continue;
    const end = day(s.datetime_end) ?? start;
    sessions.push({ start, end: end < start ? start : end });
  }

  const days = new Set<ISODate>();
  let first: ISODate | null = null;
  let last: ISODate | null = null;
  for (const s of sessions) {
    if (s.end < from || s.start > to) continue;
    const a = s.start < from ? from : s.start;
    const b = s.end > to ? to : s.end;
    if (!first || a < first) first = a;
    if (!last || b > last) last = b;
    if (daysBetween(s.start, s.end) > ONGOING_DAYS) continue;
    for (let i = 0; i <= daysBetween(a, b); i++) days.add(addDays(a, i));
  }
  if (!first || !last) return null;
  // Gallery shows open most days for weeks; they don't fill beds on any one.
  const ongoing = days.size > ONGOING_DAYS || isExhibition(event.category);
  return { days: ongoing ? [] : Array.from(days).sort(), start: first, end: last };
}

const isExhibition = (category: EventfindaEvent["category"]) =>
  category?.id === EXHIBITIONS || category?.parent_id === EXHIBITIONS;

// "Te Raukura ki Kapiti, Coastlands Theatre, Paraparaumu, Kapiti Coast"
// -> venue "Te Raukura ki Kapiti, Coastlands Theatre", town "Paraparaumu":
// the first part of the summary that isn't the venue or a region.
function venueAndTown(event: EventfindaEvent): { venue: string; town: string } {
  const parts = (event.location?.summary || event.location_summary || "").split(",").map((p) => p.trim()).filter(Boolean);
  const venue = event.location?.name?.trim() || parts[0] || "";
  const inVenue = venue.split(",").map((p) => p.trim().toLowerCase());
  const town = parts.find((p) => !inVenue.includes(p.toLowerCase()) && !/\bregion$/i.test(p)) ?? "";
  return { venue, town };
}

export function toLocalEvent(event: EventfindaEvent, from: ISODate, to: ISODate): LocalEvent | null {
  if (event.is_cancelled) return null;
  const point = event.point ?? event.location?.point;
  if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return null;
  const dates = daysInRange(event, from, to);
  if (!dates) return null;
  return {
    id: String(event.id),
    name: event.name.trim(),
    category: mapCategory(event.category),
    size: estimateSize(event),
    ...dates,
    ...venueAndTown(event),
    lat: point.lat,
    lng: point.lng,
    url: event.url,
  };
}
