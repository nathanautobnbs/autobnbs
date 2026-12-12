"use client";

import { browserSupabase, check, currentUserId } from "@/lib/supabase/browser";
import { normaliseListingInput, type ListingInput } from "./types";

// The Listing Optimiser form as the host last left it, one per property
// (property_listing_drafts, supabase/property_profiles.sql). Only the
// inputs; each optimisation's results are in ./versionRepository.ts.
export interface ListingDraftRepository {
  load(propertyId: string): Promise<ListingInput | null>;
  save(propertyId: string, draft: ListingInput): Promise<void>;
}

// Where the draft lived before accounts, for the one-off import.
export const LEGACY_LISTING_DRAFT_KEY = "autobnbs.listing.draft";

// The one-per-account draft (listing_drafts) from before drafts belonged
// to a property. The migration moved everyone's who had a property; the
// rest are moved here, to the first property they open.
export const accountListingDraft = {
  async load(): Promise<ListingInput | null> {
    const userId = await currentUserId();
    const row = check(
      await browserSupabase().from("listing_drafts").select("draft").eq("user_id", userId).maybeSingle(),
      "load your draft"
    ) as { draft: unknown } | null;
    return row?.draft ? normaliseListingInput(row.draft) : null;
  },

  // Used by the import of pre-accounts browser data.
  async save(draft: ListingInput): Promise<void> {
    const userId = await currentUserId();
    check(
      await browserSupabase().from("listing_drafts").upsert({ user_id: userId, draft, updated_at: new Date().toISOString() }),
      "save your draft"
    );
  },

  async remove(): Promise<void> {
    const userId = await currentUserId();
    check(await browserSupabase().from("listing_drafts").delete().eq("user_id", userId), "move your draft");
  },
};

export const supabaseListingDraftRepository: ListingDraftRepository = {
  async load(propertyId) {
    const userId = await currentUserId();
    const row = check(
      await browserSupabase()
        .from("property_listing_drafts")
        .select("draft")
        .eq("user_id", userId)
        .eq("property_id", propertyId)
        .maybeSingle(),
      "load your draft"
    ) as { draft: unknown } | null;
    if (row?.draft) return normaliseListingInput(row.draft);

    // An account-wide draft from before: it becomes this property's.
    const legacy = await accountListingDraft.load().catch(() => null);
    if (!legacy) return null;
    await this.save(propertyId, legacy);
    await accountListingDraft.remove().catch(() => {});
    return legacy;
  },

  async save(propertyId, draft) {
    const userId = await currentUserId();
    check(
      await browserSupabase()
        .from("property_listing_drafts")
        .upsert({ user_id: userId, property_id: propertyId, draft, updated_at: new Date().toISOString() }),
      "save your draft"
    );
  },
};

export const listingDraftRepository: ListingDraftRepository = supabaseListingDraftRepository;
