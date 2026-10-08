import { NextRequest, NextResponse } from "next/server";
import { validateICalUrl } from "@/lib/cleaning/icalUrl";
import { parseICal } from "@/lib/cleaning/ical";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

const FETCH_TIMEOUT_MS = 10_000;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;

class ICalFetchError extends Error {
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
async function fetchICal(start: URL): Promise<string> {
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

function clientKey(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}

export async function POST(req: NextRequest) {
  if (isRateLimited(`cleaning:ical:${clientKey(req)}`, { windowMs: 10 * 60 * 1000, max: 60 })) {
    return NextResponse.json({ error: "Too many syncs. Please try again in a few minutes." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const check = validateICalUrl(typeof body?.url === "string" ? body.url : "");
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: 400 });
  }

  let text: string;
  try {
    text = await fetchICal(check.url);
  } catch (err) {
    if (err instanceof ICalFetchError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof Error && err.name === "TimeoutError") {
      return NextResponse.json({ error: "Airbnb took too long to respond. Try again shortly." }, { status: 504 });
    }
    return NextResponse.json({ error: "Couldn't reach Airbnb. Check your connection and try again." }, { status: 502 });
  }

  if (!text.includes("BEGIN:VCALENDAR")) {
    return NextResponse.json(
      { error: "That link didn't return a calendar. Make sure you copied the export link ending in .ics." },
      { status: 422 }
    );
  }

  return NextResponse.json({ bookings: parseICal(text) });
}
