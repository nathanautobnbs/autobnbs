import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { siteUrl } from "@/lib/cleaning/http";
import { isSupabaseConfigured } from "@/lib/cleaning/supabase";
import { recordUndeliverable } from "@/lib/email/notices";

export const runtime = "nodejs";

// Resend calls this when an email we sent bounces, is marked as spam, or
// isn't sent because the address is on Resend's suppression list. Signed
// with RESEND_WEBHOOK_SECRET (Resend dashboard > Webhooks), checked here.
//
// An email to a cleaner: the host gets a dashboard notice and an email
// ("We couldn't deliver to <cleaner>: check their email address"). A host's
// own address: logged, and listed on /admin. See lib/email/notices.ts.
export async function POST(req: NextRequest) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret || !isSupabaseConfigured()) {
    return NextResponse.json({ error: "Not set up." }, { status: 503 });
  }

  const payload = await req.text();
  let event;
  try {
    event = new Resend(process.env.RESEND_API_KEY ?? "re_unused").webhooks.verify({
      payload,
      headers: {
        id: req.headers.get("svix-id") ?? "",
        timestamp: req.headers.get("svix-timestamp") ?? "",
        signature: req.headers.get("svix-signature") ?? "",
      },
      webhookSecret: secret,
    });
  } catch {
    return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  }

  const problem =
    event.type === "email.bounced" || event.type === "email.suppressed"
      ? ("bounced" as const)
      : event.type === "email.complained"
        ? ("complained" as const)
        : null;
  // Other events (delivered, opened…) aren't needed.
  if (!problem) return NextResponse.json({ ok: true, ignored: event.type });

  const data = event.data as { email_id: string; subject?: string; bounce?: { message?: string; type?: string } };
  try {
    const result = await recordUndeliverable(
      data.email_id,
      problem,
      { subject: data.subject ?? "", message: [data.bounce?.type, data.bounce?.message].filter(Boolean).join(": ") },
      siteUrl(req)
    );
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    // Resend tries again later.
    console.error(`Resend webhook (${event.type} ${data.email_id}) failed:`, err);
    return NextResponse.json({ error: "Couldn't record it." }, { status: 500 });
  }
}
