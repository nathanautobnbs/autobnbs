import type { SchedulerProperty } from "@/lib/cleaning/types";

// How a property is named in the switcher and anywhere several properties
// are listed together: "Queenstown – Frankton" (name – area).

const COUNTRY = /^(new zealand|nz|aotearoa)$/i;

// The suburb or town from a street address, e.g.
//   "12 Harbour Road, Lyttelton 8082"              → "Lyttelton"
//   "5 Main Street, Frankton, Queenstown 9300"     → "Frankton"
//   "Unit 3, 40 Beach Rd, Mount Maunganui, NZ"     → "Mount Maunganui"
// The first part after the street line, without a postcode. "" if there's
// nothing usable.
export function deriveArea(address: string): string {
  const parts = address
    .split(",")
    .map((p) => p.replace(/\b\d{4}\b/g, "").replace(/\s+/g, " ").trim())
    .filter((p) => p && !COUNTRY.test(p));
  // The street line is the first part with a house number (a "Unit 3"
  // line before it is skipped too).
  const street = parts.findIndex((p) => /\d/.test(p) && /[a-z]{3,}/i.test(p.replace(/^(unit|flat|apt)\b/i, "")));
  const rest = parts.slice(street + 1).filter((p) => !/^\d/.test(p));
  return (rest[0] ?? "").slice(0, 100);
}

export const areaOf = (p: Pick<SchedulerProperty, "area" | "address">) => p.area.trim() || deriveArea(p.address);

export function propertyLabel(p: Pick<SchedulerProperty, "name" | "area" | "address">): string {
  const area = areaOf(p);
  return area && area.toLowerCase() !== p.name.trim().toLowerCase() ? `${p.name} – ${area}` : p.name;
}

// "Frankton, Queenstown, New Zealand"-style text for the Listing
// Optimiser's location box: the address without the street line.
export function listingLocation(p: Pick<SchedulerProperty, "area" | "address">): string {
  const parts = p.address
    .split(",")
    .map((s) => s.replace(/\b\d{4}\b/g, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const street = parts.findIndex((s) => /\d/.test(s));
  const places = parts.slice(street + 1).filter((s) => !/^\d/.test(s) && !COUNTRY.test(s));
  if (p.area.trim() && !places.some((s) => s.toLowerCase() === p.area.trim().toLowerCase())) places.unshift(p.area.trim());
  return places.length ? `${places.join(", ")}, New Zealand`.slice(0, 150) : "";
}
