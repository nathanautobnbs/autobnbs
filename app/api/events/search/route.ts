import { NextRequest, NextResponse } from "next/server";
import { addDays } from "@/lib/cleaning/dates";
import { requireSubscriber } from "@/lib/billing/entitlement";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";
import { EventfindaNotConfiguredError, searchEventfinda } from "@/lib/events/eventfinda/client";
import { locateNZ } from "@/lib/events/geocode";
import { distanceKm } from "@/lib/events/geo";
import type { EventSearchResult } from "@/lib/events/types";

export const runtime = "nodejs";
// A first search for a busy area pages through Eventfinda at one request
// a second; after that it's cached.
export const maxDuration = 60;

const RADII = [10, 25, 50];
const RANGES = [30, 60, 90];
const MAX_LOCATION = 200;

// Today in New Zealand, whatever the server's timezone.
const nzToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(new Date());

// Body: { location: an address or place name, radiusKm: 10 | 25 | 50, days: 30 | 60 | 90 }.
// POST so a property's address stays out of URLs and logs.
export async function POST(req: NextRequest) {
  const auth = await requireSubscriber();
  if ("error" in auth) return auth.error;
  if (isRateLimited(`events:search:${auth.user.id}`, { windowMs: 10 * 60 * 1000, max: 60 })) {
    return NextResponse.json({ error: "Too many searches. Please try again in a few minutes." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const location = typeof body?.location === "string" ? body.location.trim().slice(0, MAX_LOCATION) : "";
  const radiusKm = RADII.includes(body?.radiusKm) ? (body.radiusKm as number) : null;
  const days = RANGES.includes(body?.days) ? (body.days as number) : null;
  if (!location) return NextResponse.json({ error: "Enter an address, suburb or town." }, { status: 400 });
  if (!radiusKm || !days) return NextResponse.json({ error: "Choose a radius and a date range." }, { status: 400 });

  try {
    const place = await locateNZ(location);
    if (!place) return NextResponse.json({ error: "Couldn't find that location.", code: "unplaced" }, { status: 404 });

    const from = nzToday();
    const to = addDays(from, days - 1);
    const { events, capped } = await searchEventfinda({ centre: place, radiusKm, from, to });
    const result: EventSearchResult = {
      place,
      from,
      to,
      // Eventfinda's radius is approximate at the edges; keep it exact.
      events: events.filter((e) => distanceKm(place, e) <= radiusKm),
      capped,
    };
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof EventfindaNotConfiguredError) {
      console.error("Event Finder:", err.message);
      return NextResponse.json({ error: "The Event Finder isn't set up yet. Please try again later." }, { status: 503 });
    }
    console.error("Event Finder search failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Couldn't load events from Eventfinda right now. Please try again shortly." }, { status: 502 });
  }
}
