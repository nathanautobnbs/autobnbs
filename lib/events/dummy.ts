import { addDays, todayISO, weekdayMondayFirst } from "@/lib/cleaning/dates";
import type { ISODate } from "@/lib/cleaning/types";
import { distanceKm, normalisePlaceName } from "./geo";
import type { EventSource } from "./source";
import type { EventCategory, EventSize, LocalEvent, Place } from "./types";

// Stand-in data until the Eventfinda API is connected. Everything here is
// made up (names, sizes, dates), with real venues and coordinates around
// Wellington and the Kāpiti Coast. Dates are relative to today so the
// page always has upcoming events to show.

// Suburbs and towns a property address or typed location can match. The
// real source would geocode instead.
const KNOWN_PLACES: Place[] = [
  { name: "Wellington Central", lat: -41.2865, lng: 174.7762 },
  { name: "Wellington", lat: -41.2865, lng: 174.7762 },
  { name: "Te Aro", lat: -41.295, lng: 174.776 },
  { name: "Thorndon", lat: -41.276, lng: 174.779 },
  { name: "Kelburn", lat: -41.286, lng: 174.766 },
  { name: "Mount Victoria", lat: -41.296, lng: 174.788 },
  { name: "Mt Victoria", lat: -41.296, lng: 174.788 },
  { name: "Oriental Bay", lat: -41.291, lng: 174.791 },
  { name: "Newtown", lat: -41.311, lng: 174.779 },
  { name: "Island Bay", lat: -41.336, lng: 174.774 },
  { name: "Kilbirnie", lat: -41.318, lng: 174.795 },
  { name: "Miramar", lat: -41.315, lng: 174.815 },
  { name: "Karori", lat: -41.285, lng: 174.738 },
  { name: "Khandallah", lat: -41.245, lng: 174.793 },
  { name: "Johnsonville", lat: -41.223, lng: 174.805 },
  { name: "Petone", lat: -41.226, lng: 174.88 },
  { name: "Lower Hutt", lat: -41.209, lng: 174.908 },
  { name: "Eastbourne", lat: -41.292, lng: 174.898 },
  { name: "Upper Hutt", lat: -41.124, lng: 175.07 },
  { name: "Porirua", lat: -41.133, lng: 174.84 },
  { name: "Plimmerton", lat: -41.082, lng: 174.865 },
  { name: "Pukerua Bay", lat: -41.033, lng: 174.896 },
  { name: "Paekākāriki", lat: -40.987, lng: 174.952 },
  { name: "Raumati South", lat: -40.95, lng: 174.975 },
  { name: "Raumati Beach", lat: -40.93, lng: 174.978 },
  { name: "Paraparaumu Beach", lat: -40.893, lng: 174.98 },
  { name: "Paraparaumu", lat: -40.915, lng: 175.006 },
  { name: "Kāpiti Coast", lat: -40.915, lng: 175.006 },
  { name: "Waikanae Beach", lat: -40.864, lng: 175.028 },
  { name: "Waikanae", lat: -40.876, lng: 175.064 },
  { name: "Peka Peka", lat: -40.833, lng: 175.043 },
  { name: "Te Horo", lat: -40.802, lng: 175.105 },
  { name: "Ōtaki Beach", lat: -40.752, lng: 175.127 },
  { name: "Ōtaki", lat: -40.758, lng: 175.15 },
];

// Weekdays as weekdayMondayFirst numbers them (Monday = 0).
const TUE = 1, WED = 2, THU = 3, FRI = 4, SAT = 5, SUN = 6;

type DummyEvent = Omit<LocalEvent, "start" | "end" | "url"> & {
  // The first `weekday` at least `afterDays` from today, so weekend events
  // land on weekends.
  afterDays: number;
  weekday: number;
  days: number;
};

const ev = (
  id: string,
  name: string,
  category: EventCategory,
  size: EventSize,
  venue: string,
  town: string,
  lat: number,
  lng: number,
  afterDays: number,
  weekday: number,
  days = 1
): DummyEvent => ({ id, name, category, size, venue, town, lat, lng, afterDays, weekday, days });

// A few weekends stack several events on purpose, so the busy dates and
// the calendar's shading have real peaks to show.
const EVENTS: DummyEvent[] = [
  // Weekend 1: stadium match plus a show in town.
  ev("d1", "Wellington Phoenix home match", "sports", "large", "Sky Stadium", "Wellington", -41.273, 174.7859, 3, SAT),
  ev("d5", "Comedy Gala Night", "arts", "medium", "The Opera House", "Wellington", -41.2898, 174.7768, 3, SAT),
  ev("d2", "Paraparaumu Beach Market", "markets", "small", "Marine Parade", "Paraparaumu Beach", -40.8888, 174.9785, 3, SUN),
  ev("d3", "Late Night Jazz on Cuba", "concerts", "small", "San Fran", "Wellington", -41.2958, 174.7745, 6, THU),
  ev("d6", "Future of Tech Summit", "conferences", "large", "Tākina Wellington Convention Centre", "Wellington", -41.2905, 174.7808, 13, TUE, 2),
  // Weekend 3: Kāpiti's big food day, with a concert and night market in Wellington.
  ev("d7", "Harbourside Night Market", "markets", "small", "Left Bank Arcade, Cuba Street", "Wellington", -41.2935, 174.7752, 16, FRI),
  ev("d8", "Kāpiti Food Fair", "festivals", "large", "Mazengarb Reserve", "Paraparaumu", -40.9065, 175.0005, 17, SAT),
  ev("d4", "NZSO: Beethoven's Ninth", "concerts", "medium", "Michael Fowler Centre", "Wellington", -41.2888, 174.7779, 17, SAT),
  ev("d9", "Wellington Half Marathon", "sports", "medium", "Wellington Waterfront", "Wellington", -41.2865, 174.779, 23, SUN),
  ev("d10", "Kāpiti Arts Trail", "arts", "medium", "Studios across the Kāpiti Coast", "Waikanae", -40.876, 175.064, 27, SAT, 2),
  ev("d12", "Health & Wellbeing Conference", "conferences", "medium", "Te Papa", "Wellington", -41.2905, 174.7822, 34, WED, 2),
  ev("d13", "Classic Car Show", "community", "medium", "Southward Car Museum", "Paraparaumu", -40.8833, 175.0186, 38, SUN),
  // Weekend 7: two large events on the same Saturday.
  ev("d11", "Wellington Phoenix home match", "sports", "large", "Sky Stadium", "Wellington", -41.273, 174.7859, 45, SAT),
  ev("d14", "Ōtaki Kite Festival", "festivals", "large", "Ōtaki Beach", "Ōtaki", -40.752, 175.122, 45, SAT, 2),
  ev("d15", "Black Caps T20 International", "sports", "large", "Sky Stadium", "Wellington", -41.273, 174.7859, 52, FRI),
  ev("d16", "Paekākāriki Village Fair", "community", "small", "Paekākāriki Memorial Hall", "Paekākāriki", -40.9875, 174.9515, 52, SUN),
  // Weekend 9: two-day festival with a car show on the Sunday.
  ev("d17", "Waterfront Summer Music Festival", "festivals", "large", "Frank Kitts Park", "Wellington", -41.288, 174.78, 59, SAT, 2),
  ev("d18", "Carols by Candlelight", "community", "medium", "Botanic Garden Soundshell", "Wellington", -41.282, 174.767, 59, SUN),
  ev("d19", "Ōtaki Race Day", "sports", "medium", "Ōtaki Racecourse", "Ōtaki", -40.759, 175.162, 73, SAT),
  ev("d20", "Les Misérables", "arts", "large", "St James Theatre", "Wellington", -41.2935, 174.7787, 79, THU, 4),
];

function datesFor(e: Pick<DummyEvent, "afterDays" | "weekday" | "days">, today: ISODate): { start: ISODate; end: ISODate } {
  let start = addDays(today, e.afterDays);
  while (weekdayMondayFirst(start) !== e.weekday) start = addDays(start, 1);
  return { start, end: addDays(start, e.days - 1) };
}

export const dummyEventSource: EventSource = {
  attribution: { name: "Eventfinda", url: "https://www.eventfinda.co.nz" },
  suggestedPlaces: KNOWN_PLACES.map((p) => p.name),

  async locate(text) {
    const query = ` ${normalisePlaceName(text)} `;
    if (!query.trim()) return null;
    // Addresses run street, suburb, city, so the earliest place named (as
    // whole words) is the most specific: "Te Aro" in "12 Cuba Street, Te
    // Aro, Wellington". At the same spot the longer name wins, so
    // "Paraparaumu Beach" beats "Paraparaumu".
    let best: { place: Place; at: number; length: number } | null = null;
    for (const place of KNOWN_PLACES) {
      const name = normalisePlaceName(place.name);
      const at = query.indexOf(` ${name} `);
      if (at === -1) continue;
      if (!best || at < best.at || (at === best.at && name.length > best.length)) best = { place, at, length: name.length };
    }
    return best?.place ?? null;
  },

  async search({ centre, radiusKm, from, to }) {
    const today = todayISO();
    return EVENTS.map((e): LocalEvent => {
      const { afterDays, weekday, days, ...rest } = e;
      return { ...rest, ...datesFor({ afterDays, weekday, days }, today), url: null };
    })
      .filter((e) => e.end >= from && e.start <= to && distanceKm(centre, e) <= radiusKm)
      .sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
  },
};
