// Shared by the Listing Optimiser's API route and dashboard UI.

export const TONES = ["warm", "luxury", "practical"] as const;
export type Tone = (typeof TONES)[number];

export type ListingInput = {
  title: string;
  description: string;
  amenities: string;
  propertyType: string;
  location: string;
  suits: string; // who the stay suits, e.g. "families, couples"
  tone: Tone | null;
};

export const SECTION_IDS = ["score", "titles", "description", "keywords", "amenities"] as const;
export type SectionId = (typeof SECTION_IDS)[number];

export type ScoreResult = {
  score: number; // 0-100
  summary: string;
  fixes: { title: string; detail: string }[]; // 3-5, most impactful first
};

export type TitlesResult = {
  titles: { title: string; angle: string; length: number }[];
};

export type DescriptionPart = {
  text: string;
  // True when the host gave nothing to go on, so `text` is a note telling
  // them what to add rather than invented copy.
  needsInfo: boolean;
};

export type DescriptionResult = {
  hook: DescriptionPart; // Airbnb's main description, max 500 characters
  theSpace: DescriptionPart;
  guestAccess: DescriptionPart;
  theArea: DescriptionPart;
  otherThings: DescriptionPart;
};

export type KeywordsResult = {
  keywords: { phrase: string; why: string }[];
};

export type AmenitiesResult = {
  amenities: { name: string; why: string }[];
};

export type SectionResults = {
  score: ScoreResult;
  titles: TitlesResult;
  description: DescriptionResult;
  keywords: KeywordsResult;
  amenities: AmenitiesResult;
};

// What the API returns for each requested section.
export type SectionOutcome<K extends SectionId> = { ok: true; data: SectionResults[K] } | { ok: false; error: string };

export const TITLE_MAX = 50;
export const HOOK_MAX = 500;

// Limits on what the host can paste, enforced by the API.
export const INPUT_LIMITS: Record<Exclude<keyof ListingInput, "tone">, number> = {
  title: 200,
  description: 6000,
  amenities: 3000,
  propertyType: 100,
  location: 150,
  suits: 200,
};
