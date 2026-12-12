// Server-only: fetches a property's calendar (iCal), for "Sync now" and the
// hourly sync (lib/cleaning/server/engine.ts).
import { readFile } from "fs/promises";
import { join } from "path";
import { parseICal } from "../ical";
import { PLATFORM_NAMES, validateICalUrl, type CalendarPlatform } from "../icalUrl";
import type { Booking } from "../types";

const FETCH_TIMEOUT_MS = 10_000;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;

// Why a sync failed, for the sync log (calendar_syncs.error_type) and the
// host's "Calendar sync failed" steps:
//   link_invalid  not a supported link, or the calendar is gone (reset or
//                 removed on Airbnb): a fresh link fixes it
//   unreachable   the site didn't answer, timed out or returned an error
//   not_calendar  the link doesn't return a calendar
export type SyncErrorType = "link_invalid" | "unreachable" | "not_calendar" | "empty" | "other";

export class ICalFetchError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly type: SyncErrorType = status === 400 || status === 404 ? "link_invalid" : status === 422 ? "not_calendar" : "unreachable"
  ) {
    super(message);
  }
}

// Reads the body but gives up past MAX_BYTES, so a huge response can't tie
// up the server.
async function readCapped(res: Response): Promise<string> {
  const declared = Number(res.headers.get("content-length"));
  if (declared > MAX_BYTES) throw new ICalFetchError("That calendar is too large to read.", 422);
  if (!res.body) return "";

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel();
      throw new ICalFetchError("That calendar is too large to read.", 422);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

// Redirects are followed by hand so every hop is re-checked against the
// allowlist (lib/cleaning/icalUrl.ts) — otherwise a redirect could point
// this server at any host.
async function fetchFromSite(start: URL, site: string): Promise<string> {
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  let url = start;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(url, {
      redirect: "manual",
      signal,
      cache: "no-store",
      headers: { Accept: "text/calendar, text/plain;q=0.9" },
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      const next = location ? validateICalUrl(new URL(location, url).toString()) : null;
      if (!next?.ok) throw new ICalFetchError(`${site} redirected the calendar link somewhere unexpected.`, 502);
      url = next.url;
      continue;
    }
    if (res.status === 404 || res.status === 410) {
      throw new ICalFetchError(`${site} couldn't find that calendar: the link may have been reset. Copy a fresh link from ${site} and paste it in.`, 404);
    }
    if (res.status === 401 || res.status === 403) {
      throw new ICalFetchError(`${site} refused that calendar link: it may have been reset. Copy a fresh link from ${site} and paste it in.`, 404);
    }
    if (!res.ok) throw new ICalFetchError(`${site} returned an error (${res.status}). We'll try again shortly.`, 502);
    return readCapped(res);
  }
  throw new ICalFetchError(`${site} redirected too many times.`, 502);
}


// Development only: with CLEANING_FAKE_ICAL_DIR set (never in production),
// a link like https://www.airbnb.co.nz/calendar/ical/test-<name>.ics reads
// <dir>/<name>.ics instead, so the scheduler can be tested with made-up
// calendars. test-unreachable-<name> fails like a site that's down.
async function fakeFeed(url: URL): Promise<string | null> {
  const dir = process.env.CLEANING_FAKE_ICAL_DIR;
  if (!dir || process.env.NODE_ENV === "production") return null;
  const m = url.pathname.match(/\/calendar\/ical\/test-([\w-]{1,80})\.ics$/);
  if (!m) return null;
  if (m[1].startsWith("unreachable-")) throw new TypeError("fetch failed");
  try {
    return await readFile(join(dir, `${m[1]}.ics`), "utf8");
  } catch {
    throw new ICalFetchError("Airbnb couldn't find that calendar: the link may have been reset. Copy a fresh link from Airbnb and paste it in.", 404);
  }
}

// The text of a property's calendar. Throws ICalFetchError (with a message
// for the host) or a network/timeout error.
export async function fetchICal(start: URL, platform: CalendarPlatform = "airbnb"): Promise<string> {
  return (await fakeFeed(start)) ?? fetchFromSite(start, PLATFORM_NAMES[platform]);
}

// Validates the link, fetches and parses it. Throws ICalFetchError with a
// message to show the host and its type.
export async function fetchBookings(rawUrl: string): Promise<Booking[]> {
  const check = validateICalUrl(rawUrl);
  if (!check.ok) throw new ICalFetchError(check.error, 400, "link_invalid");
  const site = PLATFORM_NAMES[check.platform];
  let text: string;
  try {
    text = await fetchICal(check.url, check.platform);
  } catch (err) {
    if (err instanceof ICalFetchError) throw err;
    if (err instanceof Error && err.name === "TimeoutError") {
      throw new ICalFetchError(`${site} took too long to respond. We'll try again shortly.`, 504);
    }
    throw new ICalFetchError(`Couldn't reach ${site}. We'll try again shortly.`, 502);
  }
  if (!text.includes("BEGIN:VCALENDAR")) {
    throw new ICalFetchError("That link didn't return a calendar. Make sure you copied the calendar export link (it usually ends in .ics).", 422);
  }
  return parseICal(text);
}
