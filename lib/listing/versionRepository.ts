"use client";

import { browserSupabase, check, currentUserId } from "@/lib/supabase/browser";
import { normaliseListingInput, type ListingInput, type SectionId, type SectionResults } from "./types";

// Each Listing Optimiser run for a property: what the host entered and the
// new listing that came back (listing_versions, supabase/property_profiles.sql).
// The database keeps the 20 newest per property.

export type ListingResults = Partial<{ [K in SectionId]: SectionResults[K] }>;

export type ListingVersion = {
  id: string;
  propertyId: string;
  input: ListingInput;
  results: ListingResults;
  titleChoice: number;
  createdAt: string;
  updatedAt: string;
};

type Row = {
  id: string;
  property_id: string;
  input: unknown;
  results: unknown;
  title_choice: number;
  created_at: string;
  updated_at: string;
};

const COLUMNS = "id,property_id,input,results,title_choice,created_at,updated_at";

const toVersion = (r: Row): ListingVersion => ({
  id: r.id,
  propertyId: r.property_id,
  input: normaliseListingInput(r.input),
  results: (r.results && typeof r.results === "object" ? r.results : {}) as ListingResults,
  titleChoice: r.title_choice,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

// The new listing's title, as chosen.
export function versionTitle(v: Pick<ListingVersion, "results" | "titleChoice">): string {
  const titles = v.results.titles?.titles ?? [];
  return titles[Math.min(v.titleChoice, titles.length - 1)]?.title ?? "";
}

export const listingVersions = {
  // Newest first.
  async list(propertyId: string, limit = 20): Promise<ListingVersion[]> {
    const userId = await currentUserId();
    const rows = check(
      await browserSupabase()
        .from("listing_versions")
        .select(COLUMNS)
        .eq("user_id", userId)
        .eq("property_id", propertyId)
        .order("created_at", { ascending: false })
        .limit(limit),
      "load your listing history"
    ) as Row[] | null;
    return (rows ?? []).map(toVersion);
  },

  async latest(propertyId: string): Promise<ListingVersion | null> {
    return (await this.list(propertyId, 1))[0] ?? null;
  },

  async create(propertyId: string, input: ListingInput, results: ListingResults, titleChoice: number): Promise<ListingVersion> {
    const userId = await currentUserId();
    const row = check(
      await browserSupabase()
        .from("listing_versions")
        .insert({ user_id: userId, property_id: propertyId, input, results, title_choice: titleChoice })
        .select(COLUMNS)
        .single(),
      "save the new listing"
    ) as Row;
    return toVersion(row);
  },

  async update(id: string, patch: { results?: ListingResults; titleChoice?: number }): Promise<void> {
    const userId = await currentUserId();
    check(
      await browserSupabase()
        .from("listing_versions")
        .update({
          ...(patch.results && { results: patch.results }),
          ...(patch.titleChoice !== undefined && { title_choice: patch.titleChoice }),
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", userId)
        .eq("id", id),
      "save the new listing"
    );
  },
};
