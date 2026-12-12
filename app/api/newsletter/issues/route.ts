import { NextResponse } from "next/server";
import { newsletterUnread, publishedIssues } from "@/lib/newsletter/store";
import { requireUser } from "@/lib/supabase/server";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Dashboard > Newsletter: every published issue, newest first, and whether
// the newest came out since the host last opened it (the sidebar dot).
export async function GET() {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  if (isRateLimited(`newsletter:issues:${auth.user.id}`, { windowMs: 10 * 60 * 1000, max: 120 })) {
    return NextResponse.json({ error: "Too many requests. Please wait a minute." }, { status: 429 });
  }
  try {
    const issues = await publishedIssues();
    return NextResponse.json({ issues, unread: await newsletterUnread(auth.user.id, issues[0]) });
  } catch (err) {
    console.error("Newsletter: loading issues failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Couldn't load the newsletter. Please try again." }, { status: 502 });
  }
}
