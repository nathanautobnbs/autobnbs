// Server-only: shared bits of the newsletter routes.
import { NextResponse, type NextRequest } from "next/server";
import { adminAccess } from "@/lib/admin";
import { isSupabaseConfigured } from "@/lib/cleaning/supabase";
import { SITE_ORIGIN } from "@/lib/site";
import { getSignedInUser } from "@/lib/supabase/server";
import { NewsletterTableMissingError } from "./store";

// Admins only (with two-step verification); anyone else gets a 404.
export async function adminGuard(): Promise<NextResponse | null> {
  if ((await adminAccess(await getSignedInUser())) !== "ok") return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "SUPABASE_SECRET_KEY is missing." }, { status: 503 });
  return null;
}

// Links in emails: the live site, or this server when testing locally.
export const siteFor = (req: NextRequest) => (process.env.NODE_ENV === "production" ? SITE_ORIGIN : req.nextUrl.origin);

export function storeError(err: unknown, what: string): NextResponse {
  if (err instanceof NewsletterTableMissingError) {
    return NextResponse.json({ error: "The newsletter isn't set up yet: run supabase/newsletter.sql.", code: "not_set_up" }, { status: 503 });
  }
  console.error(`Newsletter admin: ${what} failed:`, err instanceof Error ? err.message : err);
  return NextResponse.json({ error: `Couldn't ${what}. Please try again.` }, { status: 502 });
}
