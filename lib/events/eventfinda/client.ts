// Server-only: Eventfinda's events API (https://www.eventfinda.co.nz/api/v2/events).
// Credentials are EVENTFINDA_USERNAME / EVENTFINDA_PASSWORD, sent as HTTP
// Basic auth, and never leave the server.
import type { EventQuery, LocalEvent } from "../types";
import { ttlCache } from "../ttlCache";
import { sharedCache } from "../sharedCache";
import { toLocalEvent, type EventfindaEvent } from "./mapping";

const API = "https://api.eventfinda.co.nz/v2/events.json";
// Eventfinda returns at most 20 events a request, and asks for no more
// than one request a second. Busy areas have hundreds of events, so we
// take the most popular PAGES * 20 and cache the result for 6 hours per
// area (location, radius and dates), shared by every server instance
// (../sharedCache.ts), so more hosts don't mean more Eventfinda requests.
const PAGE_SIZE = 20;
const PAGES = 10;
const MIN_GAP_MS = 1050;
const CACHE_MS = 6 * 60 * 60 * 1000;

const FIELDS =
  "event:(id,url,name,datetime_start,datetime_end,location_summary,is_featured,is_cancelled,point,location,category,sessions)," +
  "location:(name,summary,point),category:(id,name,parent_id),session:(datetime_start,datetime_end,is_cancelled)";

export class EventfindaNotConfiguredError extends Error {}
export class EventfindaError extends Error {}

function credentials(): string {
  const username = process.env.EVENTFINDA_USERNAME;
  const password = process.env.EVENTFINDA_PASSWORD;
  if (!username || !password) throw new EventfindaNotConfiguredError("EVENTFINDA_USERNAME and EVENTFINDA_PASSWORD aren't set.");
  return "Basic " + Buffer.from(`${username}:${password}`).toString("base64");
}

// One request a second across every search on this server instance.
let nextSlot = 0;
async function waitForSlot() {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + MIN_GAP_MS;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

async function fetchPage(query: EventQuery, offset: number): Promise<{ events: EventfindaEvent[] }> {
  const url = new URL(API);
  url.searchParams.set("point", `${query.centre.lat.toFixed(5)},${query.centre.lng.toFixed(5)}`);
  url.searchParams.set("radius", String(query.radiusKm));
  url.searchParams.set("start_date", `${query.from} 00:00:00`);
  url.searchParams.set("end_date", `${query.to} 23:59:59`);
  url.searchParams.set("order", "popularity");
  url.searchParams.set("rows", String(PAGE_SIZE));
  url.searchParams.set("offset", String(offset));
  url.searchParams.set("fields", FIELDS);

  await waitForSlot();
  const res = await fetch(url, {
    headers: { Authorization: credentials(), Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new EventfindaError(`Eventfinda answered ${res.status}`);
  const body = await res.json();
  return { events: Array.isArray(body?.events) ? body.events : [] };
}

export type EventfindaResult = { events: LocalEvent[]; capped: boolean };

async function load(query: EventQuery): Promise<EventfindaResult> {
  const raw: EventfindaEvent[] = [];
  let capped = false;
  for (let page = 0; page < PAGES; page++) {
    const { events } = await fetchPage(query, page * PAGE_SIZE);
    raw.push(...events);
    // Eventfinda's own count runs high, so stop on a short page instead.
    if (events.length < PAGE_SIZE) break;
    if (page === PAGES - 1) capped = true;
  }

  const seen = new Set<string>();
  const events: LocalEvent[] = [];
  for (const e of raw) {
    const event = toLocalEvent(e, query.from, query.to);
    if (!event || seen.has(event.id)) continue;
    seen.add(event.id);
    events.push(event);
  }
  events.sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
  return { events, capped };
}

const cached = ttlCache<EventfindaResult>(CACHE_MS);

// Events within the radius that run on any day in [from, to], soonest first.
// Cached per location (to about 100 m), radius and date range.
export function searchEventfinda(query: EventQuery): Promise<EventfindaResult> {
  credentials(); // fail fast, before caching anything, when it isn't set up
  const key = [query.centre.lat.toFixed(3), query.centre.lng.toFixed(3), query.radiusKm, query.from, query.to].join("|");
  return cached(key, () => sharedCache(["eventfinda-search", key], CACHE_MS / 1000, () => load(query)));
}

// Just how many events within the radius run on any day in [from, to] (for
// the Reports page): one request, Eventfinda's own total. Its radius is
// approximate at the edges. Cached like searches.
const counted = ttlCache<number>(CACHE_MS);

export function countEventfinda(query: EventQuery): Promise<number> {
  credentials();
  const key = [query.centre.lat.toFixed(3), query.centre.lng.toFixed(3), query.radiusKm, query.from, query.to].join("|");
  return counted(key, () => sharedCache(["eventfinda-count", key], CACHE_MS / 1000, async () => {
    const url = new URL(API);
    url.searchParams.set("point", `${query.centre.lat.toFixed(5)},${query.centre.lng.toFixed(5)}`);
    url.searchParams.set("radius", String(query.radiusKm));
    url.searchParams.set("start_date", `${query.from} 00:00:00`);
    url.searchParams.set("end_date", `${query.to} 23:59:59`);
    url.searchParams.set("rows", "1");
    url.searchParams.set("fields", "event:(id)");
    await waitForSlot();
    const res = await fetch(url, {
      headers: { Authorization: credentials(), Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new EventfindaError(`Eventfinda answered ${res.status}`);
    const count = Number((await res.json())?.["@attributes"]?.count);
    if (!Number.isFinite(count)) throw new EventfindaError("Eventfinda gave no count");
    return count;
  }));
}
