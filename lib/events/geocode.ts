// Server-only: NZ addresses and place names to coordinates, with
// OpenStreetMap's Nominatim (https://nominatim.org). Its usage policy asks
// for at most one request a second, an identifying User-Agent and caching,
// and its data needs "© OpenStreetMap contributors" shown with the results
// (the Event Finder's footer does this).
import type { Place } from "./types";
import { ttlCache } from "./ttlCache";

const NOMINATIM = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "AutoBNBs Event Finder (https://www.autobnbs.com)";
const MIN_GAP_MS = 1100;
const CACHE_MS = 7 * 24 * 60 * 60 * 1000;

type NominatimResult = {
  lat: string;
  lon: string;
  name?: string;
  address?: Record<string, string | undefined>;
};

let nextSlot = 0;
async function waitForSlot() {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + MIN_GAP_MS;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

async function lookup(q: string): Promise<NominatimResult | null> {
  const url = new URL(NOMINATIM);
  url.searchParams.set("q", q);
  url.searchParams.set("countrycodes", "nz");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("limit", "1");
  await waitForSlot();
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, "Accept-Language": "en-NZ" },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Geocoding answered ${res.status}`);
  const results = (await res.json()) as NominatimResult[];
  return results[0] ?? null;
}

// "Raumati Beach, Paraparaumu" for an address, the suburb and town it's in.
function placeName(result: NominatimResult, fallback: string): string {
  const a = result.address ?? {};
  const local = a.suburb || a.neighbourhood || a.village || a.hamlet;
  const town = a.town || a.city || a.municipality;
  const parts = [local, town].filter((p, i, all): p is string => !!p && all.indexOf(p) === i);
  return parts.join(", ") || result.name || fallback;
}

// Tries the full text first, then drops leading parts ("Flat 2", the
// street) until something places, so an address OpenStreetMap doesn't know
// still lands on its suburb or town.
async function geocode(text: string): Promise<Place | null> {
  const parts = text.split(",").map((p) => p.trim()).filter(Boolean);
  for (let i = 0; i < parts.length && i < 3; i++) {
    const result = await lookup(parts.slice(i).join(", "));
    if (result) {
      const lat = Number(result.lat);
      const lng = Number(result.lon);
      if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng, name: placeName(result, parts[i]) };
    }
  }
  return null;
}

const cached = ttlCache<Place | null>(CACHE_MS, 2000);

export function locateNZ(text: string): Promise<Place | null> {
  const key = text.toLowerCase().replace(/\s+/g, " ").trim();
  if (!key) return Promise.resolve(null);
  return cached(key, () => geocode(text));
}
