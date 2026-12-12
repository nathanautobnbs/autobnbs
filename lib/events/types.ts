import type { ISODate } from "@/lib/cleaning/types";

export type GeoPoint = { lat: number; lng: number };

// A searchable centre: a property's address or a typed location, resolved
// to coordinates.
export type Place = GeoPoint & { name: string };

export type EventCategory = "concerts" | "sports" | "festivals" | "conferences" | "arts" | "markets" | "community";

export type EventSize = "small" | "medium" | "large";

export const CATEGORY_LABELS: Record<EventCategory, string> = {
  concerts: "Concerts",
  sports: "Sports",
  festivals: "Festivals",
  conferences: "Conferences & expos",
  arts: "Arts & theatre",
  markets: "Markets",
  community: "Community",
};

// Eventfinda doesn't publish attendance, so sizes are estimates from the
// venue and the type of event (see ./eventfinda/mapping.ts).
export const SIZE_LABELS: Record<EventSize, { label: string; attendance: string }> = {
  small: { label: "Small", attendance: "under 1,000 people" },
  medium: { label: "Medium", attendance: "1,000–5,000 people" },
  large: { label: "Large", attendance: "5,000+ people" },
};

// One Eventfinda event, flattened to the dates inside the search range.
export type LocalEvent = GeoPoint & {
  id: string;
  name: string;
  category: EventCategory;
  size: EventSize; // an estimate
  start: ISODate; // first day it runs within the range
  end: ISODate; // last day it runs within the range
  // The days it actually runs within the range: a weekly quiz is four
  // Tuesdays, not every day of the month. Empty for long-running events
  // (a months-long exhibition), which don't make any one date busier.
  days: ISODate[];
  venue: string;
  town: string;
  url: string; // its Eventfinda page
};

export type EventQuery = {
  centre: GeoPoint;
  radiusKm: number;
  from: ISODate;
  to: ISODate; // inclusive
};

// What /api/events/search returns.
export type EventSearchResult = {
  place: Place;
  from: ISODate;
  to: ISODate;
  events: LocalEvent[];
  // True when the area has more events than we fetch (200), so `events`
  // holds the most popular ones.
  capped: boolean;
};
