"use client";

import { browserSupabase, check, currentUserId } from "@/lib/supabase/browser";
import { normaliseListingInput, type ListingInput } from "./types";

// The Listing Optimiser form as the host last left it, one per account
// (listing_drafts). Only the inputs are kept, not the AI's results.
export interface ListingDraftRepository {
  load(): Promise<ListingInput | null>;
  save(draft: ListingInput): Promise<void>;
}

// Where the draft lived before accounts, for the one-off import.
export const LEGACY_LISTING_DRAFT_KEY = "autobnbs.listing.draft";

export const supabaseListingDraftRepository: ListingDraftRepository = {
  async load() {
    const userId = await currentUserId();
    const row = check(
      await browserSupabase().from("listing_drafts").select("draft").eq("user_id", userId).maybeSingle(),
      "load your draft"
    ) as { draft: unknown } | null;
    return row?.draft ? normaliseListingInput(row.draft) : null;
  },

  async save(draft) {
    const userId = await currentUserId();
    check(
      await browserSupabase()
        .from("listing_drafts")
        .upsert({ user_id: userId, draft, updated_at: new Date().toISOString() }),
      "save your draft"
    );
  },
};

export const listingDraftRepository: ListingDraftRepository = supabaseListingDraftRepository;
