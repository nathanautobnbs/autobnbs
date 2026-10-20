// Shared by the Listing Optimiser's API route and dashboard UI.
import { amenityName } from "./amenities";

export const TONES = ["warm", "luxury", "practical"] as const;
export type Tone = (typeof TONES)[number];

export type ListingInput = {
  title: string;
  description: string;
  // Airbnb amenity names, plus anything else the host added as typed.
  amenities: string[];
  propertyType: string;
  location: string;
  suits: string; // who the stay suits, e.g. "families, couples"
  tone: Tone | null;
};

export const EMPTY_LISTING_INPUT: ListingInput = {
  title: "",
  description: "",
  amenities: [],
  propertyType: "",
  location: "",
  suits: "",
  tone: null,
};

// The text fields of Airbnb's listing editor that the optimiser writes,
// after the title. Missing details are written as [placeholders].
export const LISTING_FIELDS = ["summary", "theSpace", "guestAccess", "otherThings"] as const;
export type ListingField = (typeof LISTING_FIELDS)[number];

export const FIELD_LABELS: Record<ListingField, string> = {
  summary: "Listing description",
  theSpace: "The space",
  guestAccess: "Guest access",
  otherThings: "Other things to note",
};

// Each can be regenerated on its own. A full optimisation makes all of
// them; "review" scores the old listing against the new one.
export const SECTION_IDS = ["titles", ...LISTING_FIELDS, "review"] as const;
export type SectionId = (typeof SECTION_IDS)[number];

export type TitlesResult = {
  // Best first, then up to two alternatives.
  titles: { title: string; angle: string; length: number }[];
};

export type FieldResult = { text: string };

export type ReviewResult = {
  oldScore: number; // 0-100
  newScore: number; // 0-100
  summary: string;
  changes: { title: string; detail: string }[]; // 3-5, most impactful first
  keywords: string[]; // search phrases worked into the new listing
};

export type SectionResults = {
  titles: TitlesResult;
  summary: FieldResult;
  theSpace: FieldResult;
  guestAccess: FieldResult;
  otherThings: FieldResult;
  review: ReviewResult;
};

// The new listing as it stands, sent back with a regenerate so the model
// can keep the other fields in mind.
export type CurrentListing = { title: string } & Record<ListingField, string>;

// What the API returns for each requested section.
export type SectionOutcome<K extends SectionId> = { ok: true; data: SectionResults[K] } | { ok: false; error: string };

export const TITLE_MAX = 50;
export const SUMMARY_MAX = 500;

// Limits on what the host can enter, enforced by the API.
export const INPUT_LIMITS = {
  title: 200,
  description: 6000,
  amenity: 60, // characters in one amenity the host types
  amenities: 80, // amenities in total
  propertyType: 100,
  location: 150,
  suits: 200,
  // Each field of the new listing sent back with a regenerate.
  currentField: 4000,
};

// Cleans a list of amenities: Airbnb names in Airbnb's spelling (so "wifi"
// or "fridge" become "Wifi" and "Refrigerator"), anything else as typed,
// no blanks or duplicates.
export function cleanAmenities(list: unknown[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (typeof item !== "string") continue;
    const typed = item.trim().replace(/\s+/g, " ").slice(0, INPUT_LIMITS.amenity);
    const name = typed ? amenityName(typed) ?? typed : "";
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
    if (out.length >= INPUT_LIMITS.amenities) break;
  }
  return out;
}

// Splits free text ("wifi, kitchen; heat pump") into amenities.
const splitAmenityText = (text: string) => text.split(/[,\n;•]+/);

// Fills in a draft saved by any version of the form. Older drafts kept
// amenities as free text, or had a separate "Other" field; both become
// entries in the one list.
export function normaliseListingInput(raw: unknown): ListingInput {
  const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const amenities = cleanAmenities([
    ...(Array.isArray(d.amenities) ? d.amenities : splitAmenityText(str(d.amenities))),
    ...splitAmenityText(str(d.amenitiesOther)),
  ]);
  return {
    title: str(d.title),
    description: str(d.description),
    amenities,
    propertyType: str(d.propertyType),
    location: str(d.location),
    suits: str(d.suits),
    tone: TONES.includes(d.tone as Tone) ? (d.tone as Tone) : null,
  };
}

// [Bracketed bits] in the new listing are details for the host to fill in.
export const PLACEHOLDER_PATTERN = /\[[^\]\n]{1,400}\]/g;

export function hasPlaceholder(text: string): boolean {
  return new RegExp(PLACEHOLDER_PATTERN.source).test(text);
}
