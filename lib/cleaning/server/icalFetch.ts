// Server-only: fetches a property's Airbnb calendar (iCal), for "Sync now"
// and the hourly sync (lib/cleaning/server/engine.ts).
import { readFile } from "fs/promises";
import { join } from "path";
import { parseICal } from "../ical";
import { validateICalUrl } from "../icalUrl";
import type { Booking } from "../types";

const FETCH_TIMEOUT_MS = 10_000;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;

export class ICalFetchError extends Error {
  constructor(message: string, readonly status: number) {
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
// Airbnb-only allowlist — otherwise a redirect could point this server at
// any host.
async function fetchFromAirbnb(start: URL): Promise<string> {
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
      if (!next?.ok) throw new ICalFetchError("Airbnb redirected the calendar link somewhere unexpected.", 502);
      url = next.url;
      continue;
    }
    if (res.status === 404 || res.status === 410) {
      throw new ICalFetchError("Airbnb couldn't find that calendar. Copy a fresh link from Airbnb and try again.", 404);
    }
    if (!res.ok) throw new ICalFetchError(`Airbnb returned an error (${res.status}). Try again shortly.`, 502);
    return readCapped(res);
  }
  throw new ICalFetchError("Airbnb redirected too many times.", 502);
}


// Development only: with CLEANING_FAKE_ICAL_DIR set (never in production),
// a link like https://www.airbnb.co.nz/calendar/ical/test-<name>.ics reads
// <dir>/<name>.ics instead, so the scheduler can be tested with made-up
// calendars.
async function fakeFeed(url: URL): Promise<string | null> {
  const dir = process.env.CLEANING_FAKE_ICAL_DIR;
  if (!dir || process.env.NODE_ENV === "production") return null;
  const m = url.pathname.match(/\/calendar\/ical\/test-([\w-]{1,80})\.ics$/);
  if (!m) return null;
  try {
    return await readFile(join(dir, `${m[1]}.ics`), "utf8");
  } catch {
    throw new ICalFetchError("Airbnb couldn't find that calendar. Copy a fresh link from Airbnb and try again.", 404);
  }
}

// The text of a property's calendar. Throws ICalFetchError (with a message
// for the host) or a network/timeout error.
export async function fetchICal(start: URL): Promise<string> {
  return (await fakeFeed(start)) ?? fetchFromAirbnb(start);
}

// Validates the link, fetches and parses it. Throws ICalFetchError with a
// message to show the host.
export async function fetchBookings(rawUrl: string): Promise<Booking[]> {
  const check = validateICalUrl(rawUrl);
  if (!check.ok) throw new ICalFetchError(check.error, 400);
  let text: string;
  try {
    text = await fetchICal(check.url);
  } catch (err) {
    if (err instanceof ICalFetchError) throw err;
    if (err instanceof Error && err.name === "TimeoutError") {
      throw new ICalFetchError("Airbnb took too long to respond. Try again shortly.", 504);
    }
    throw new ICalFetchError("Couldn't reach Airbnb. Check your connection and try again.", 502);
  }
  if (!text.includes("BEGIN:VCALENDAR")) {
    throw new ICalFetchError("That link didn't return a calendar. Make sure you copied the export link ending in .ics.", 422);
  }
  return parseICal(text);
}
