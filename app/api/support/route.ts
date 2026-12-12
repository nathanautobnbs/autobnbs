import { NextRequest, NextResponse } from "next/server";
import { sendEmail } from "@/lib/email/send";
import { loadProfile } from "@/lib/billing/stripeSync";
import { isSupabaseConfigured, supabaseRest } from "@/lib/cleaning/supabase";
import { buildSupportEmails, SUPPORT_INBOX, type SupportRequest } from "@/lib/support/emails";
import { requireUser } from "@/lib/supabase/server";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";
import { verifyTurnstile } from "@/lib/turnstile";

export const runtime = "nodejs";

// "Contact support" in the dashboard. multipart/form-data: subject,
// message and an optional screenshot. Emails contact@autobnbs.com (Reply-To
// the host) with who they are and their plan, then sends the host a copy.
//
// Rate-limited twice: in memory per server instance (quick bursts), and by
// counting the host's rows in support_requests (supabase/support.sql),
// which holds across instances and restarts.
const LIMITS = { subject: 150, message: 5000 };
const PER_HOUR = 5;
const PER_DAY = 15;
// Vercel caps request bodies at 4.5 MB, so the screenshot has to fit under that.
const MAX_SCREENSHOT_BYTES = 4 * 1024 * 1024;

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

// The image type from the file's first bytes, not the name or the type the
// browser claims.
function imageType(bytes: Uint8Array): { mime: string; ext: string } | null {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts(0x89, 0x50, 0x4e, 0x47)) return { mime: "image/png", ext: "png" };
  if (starts(0xff, 0xd8, 0xff)) return { mime: "image/jpeg", ext: "jpg" };
  if (starts(0x47, 0x49, 0x46, 0x38)) return { mime: "image/gif", ext: "gif" };
  if (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

async function recentRequests(userId: string, sinceMs: number): Promise<number> {
  const since = new Date(Date.now() - sinceMs).toISOString();
  const res = await supabaseRest(
    `support_requests?user_id=eq.${userId}&created_at=gte.${encodeURIComponent(since)}&select=id`,
    { method: "HEAD", headers: { Prefer: "count=exact" } }
  );
  return Number(res.headers.get("content-range")?.split("/")[1] ?? 0) || 0;
}

const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();

export async function POST(req: NextRequest) {
  const key = process.env.RESEND_API_KEY;
  if (!key || !isSupabaseConfigured()) {
    return fail("Support messages aren't available right now. Please email contact@autobnbs.com.", 503);
  }
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { user } = auth;
  if (!user.email) return fail("Your account has no email address for us to reply to.", 400);
  if (isRateLimited(`support:${user.id}`, { windowMs: 10 * 60 * 1000, max: 3 })) {
    return fail("You've sent a few messages in a row. Please wait a few minutes, or email contact@autobnbs.com.", 429);
  }

  const form = await req.formData().catch(() => null);
  if (!form) return fail("Invalid request.", 400);
  // Cloudflare Turnstile (lib/turnstile.ts), as on the contact form.
  const captcha = await verifyTurnstile(form.get("turnstileToken"), req.headers.get("x-forwarded-for")?.split(",")[0].trim() || null);
  if (!captcha.ok) {
    return fail(captcha.reason === "not_configured" ? "Support messages aren't available right now. Please email contact@autobnbs.com." : "The bot check didn't go through. Please try again.", 400);
  }
  const field = (name: keyof typeof LIMITS) => {
    const v = form.get(name);
    return typeof v === "string" ? v.trim() : "";
  };
  const subject = oneLine(field("subject"));
  const message = field("message");
  if (!subject) return fail("Add a subject.", 400);
  if (!message) return fail("Add a message.", 400);
  if (subject.length > LIMITS.subject) return fail(`Keep the subject under ${LIMITS.subject} characters.`, 400);
  if (message.length > LIMITS.message) return fail(`Keep the message under ${LIMITS.message} characters.`, 400);

  let screenshot: SupportRequest["screenshot"] = null;
  const file = form.get("screenshot");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_SCREENSHOT_BYTES) return fail("The screenshot needs to be under 4 MB.", 400);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = imageType(bytes);
    if (!type) return fail("The screenshot needs to be a PNG, JPG, GIF or WebP image.", 400);
    screenshot = { filename: `screenshot.${type.ext}`, content: Buffer.from(bytes).toString("base64"), contentType: type.mime };
  }

  try {
    const [lastHour, lastDay] = await Promise.all([
      recentRequests(user.id, 60 * 60 * 1000),
      recentRequests(user.id, 24 * 60 * 60 * 1000),
    ]);
    if (lastHour >= PER_HOUR || lastDay >= PER_DAY) {
      return fail("You've reached the limit for support messages for now. Please email contact@autobnbs.com.", 429);
    }

    const profile = await loadProfile(user.id);
    const [extra] = (await (
      await supabaseRest(`profiles?id=eq.${user.id}&select=phone,cancel_at`, { method: "GET" })
    ).json()) as { phone: string; cancel_at: string | null }[];
    const request: SupportRequest = {
      subject,
      message,
      screenshot,
      customer: {
        id: user.id,
        name: profile?.name ?? "",
        email: user.email,
        phone: extra?.phone ?? "",
        status: profile?.subscription_status ?? "none",
        propertyLimit: profile?.property_limit ?? 0,
        cancelAt: extra?.cancel_at ?? null,
        stripeCustomerId: profile?.stripe_customer_id ?? null,
      },
    };
    const emails = buildSupportEmails(request);
    await sendEmail({
      from: `AutoBNBs Host Tools <${SUPPORT_INBOX}>`,
      to: SUPPORT_INBOX,
      replyTo: emails.replyTo,
      subject: emails.toUs.subject,
      html: emails.toUs.html,
      text: emails.toUs.text,
      attachments: screenshot ? [{ filename: screenshot.filename, content: screenshot.content, contentType: screenshot.contentType }] : undefined,
      kind: "support.to_us",
      audience: "admin",
      userId: user.id,
      category: "essential",
    });

    await supabaseRest("support_requests", {
      method: "POST",
      body: JSON.stringify({ user_id: user.id, subject, has_screenshot: !!screenshot }),
    }).catch((err) => console.error("Couldn't record support request:", err));

    // A copy for the host. Ours has already gone, so a failure here isn't one for them.
    const confirmationSent = await sendEmail({
      from: `AutoBNBs <${SUPPORT_INBOX}>`,
      to: user.email,
      replyTo: SUPPORT_INBOX,
      subject: emails.toCustomer.subject,
      html: emails.toCustomer.html,
      text: emails.toCustomer.text,
      kind: "support.copy",
      audience: "host",
      userId: user.id,
      category: "essential",
    })
      .then(() => true)
      .catch((err) => {
        console.error("Support confirmation email failed:", err);
        return false;
      });

    return NextResponse.json({ ok: true, confirmationSent });
  } catch (err) {
    console.error("Support request failed:", err);
    return fail("Couldn't send your message. Please try again, or email contact@autobnbs.com.", 502);
  }
}
