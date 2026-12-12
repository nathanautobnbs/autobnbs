import type { EventSearchResult } from "./types";

// What the Event Finder reads, in the browser. Searches go through
// /api/events/search, which geocodes the location and queries Eventfinda
// on the server (lib/events/eventfinda), so the credentials never reach
// the browser.

// Eventfinda's terms: a "Powered by Eventfinda" link to their homepage on
// every page that shows their events. Locations come from OpenStreetMap.
export const ATTRIBUTION = {
  eventfinda: { label: "Powered by Eventfinda", url: "https://www.eventfinda.co.nz" },
  osm: { label: "Locations © OpenStreetMap contributors", url: "https://www.openstreetmap.org/copyright" },
};

// Offered in the location box; any NZ address or place name works.
export const SUGGESTED_PLACES = [
  "Auckland Central",
  "Wellington Central",
  "Christchurch Central",
  "Hamilton",
  "Tauranga",
  "Mount Maunganui",
  "Rotorua",
  "Taupō",
  "Napier",
  "New Plymouth",
  "Palmerston North",
  "Nelson",
  "Queenstown",
  "Wānaka",
  "Dunedin",
  "Te Aro, Wellington",
  "Petone",
  "Porirua",
  "Paraparaumu",
  "Paraparaumu Beach",
  "Waikanae",
  "Ōtaki",
];

export class EventSearchError extends Error {}

// null when the location can't be placed.
export async function searchEvents(query: {
  location: string;
  radiusKm: number;
  days: number;
  signal?: AbortSignal;
}): Promise<EventSearchResult | null> {
  const res = await fetch("/api/events/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ location: query.location, radiusKm: query.radiusKm, days: query.days }),
    signal: query.signal,
  });
  const body = await res.json().catch(() => null);
  if (res.status === 404 && body?.code === "unplaced") return null;
  if (!res.ok) throw new EventSearchError(body?.error || "Couldn't load events. Please try again.");
  return body as EventSearchResult;
}
