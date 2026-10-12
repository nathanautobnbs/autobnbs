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
  conferences: "Conferences",
  arts: "Arts & theatre",
  markets: "Markets",
  community: "Community",
};

export const SIZE_LABELS: Record<EventSize, { label: string; attendance: string }> = {
  small: { label: "Small", attendance: "under 1,000 people" },
  medium: { label: "Medium", attendance: "1,000–5,000 people" },
  large: { label: "Large", attendance: "5,000+ people" },
};

// Shaped after what Eventfinda returns for an event (name, sessions'
// first/last dates, location with a point, category), flattened.
export type LocalEvent = GeoPoint & {
  id: string;
  name: string;
  category: EventCategory;
  size: EventSize;
  start: ISODate;
  end: ISODate; // same as start for one-day events
  venue: string;
  town: string;
  url: string | null;
};

export type EventQuery = {
  centre: GeoPoint;
  radiusKm: number;
  from: ISODate;
  to: ISODate; // inclusive
};
