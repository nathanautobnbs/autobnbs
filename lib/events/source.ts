import { dummyEventSource } from "./dummy";
import type { EventQuery, LocalEvent, Place } from "./types";

// Everything the Event Finder reads goes through this interface. To use
// Eventfinda for real, add an implementation that calls a server route
// (the API key must stay server-side) which queries Eventfinda's events
// endpoint by point + radius and date range, maps the results to
// LocalEvent, and swap it in below — no component changes needed. Then
// set EVENTS_LIVE in ./config.ts to true to show it.
export interface EventSource {
  // Shown under the results, as Eventfinda's terms require.
  attribution: { name: string; url: string };
  // Offered as suggestions in the location box.
  suggestedPlaces: string[];
  // A property address or typed location -> coordinates, or null if it
  // can't be placed.
  locate(text: string): Promise<Place | null>;
  // Events within the radius that run on any day in [from, to], soonest first.
  search(query: EventQuery): Promise<LocalEvent[]>;
}

export const eventSource: EventSource = dummyEventSource;
