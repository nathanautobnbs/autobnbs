// Server-only: saves a host's agreement to the current terms on their
// profile (terms_accepted_at and terms_version), timed by the database.
import { supabaseRest } from "@/lib/cleaning/supabase";
import { TERMS_VERSION } from "@/lib/legal";

export async function recordTermsAcceptance(userId: string): Promise<void> {
  await supabaseRest("rpc/accept_terms", {
    method: "POST",
    body: JSON.stringify({ p_user_id: userId, p_version: TERMS_VERSION }),
  });
}

// Whether a profile's saved agreement covers the current terms.
export function hasAcceptedCurrentTerms(profile: { terms_version: string | null }): boolean {
  return profile.terms_version === TERMS_VERSION;
}
