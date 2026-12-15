import { NextRequest, NextResponse } from "next/server";
import { htmlToText, sendEmail } from "@/lib/email/send";
import { FONT, INK, LINE, MUTED, TINT, detailRow, emailShell, escapeHtml } from "@/lib/cleaning/jobEmail";
import { COMPANY } from "@/lib/legal";
import { INTEREST_OPTIONS, parseInterest } from "@/lib/contact/interest";
import { SITE_ORIGIN } from "@/lib/site";
import { verifyTurnstile } from "@/lib/turnstile";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

function buildConfirmationEmail(firstName: string, interest: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>We've received your enquiry</title>
</head>
<body style="margin:0;padding:0;background-color:#f5eff3;font-family:Georgia,'Times New Roman',serif;">

  <!-- Wrapper -->
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f5eff3;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">

          <!-- Header -->
          <tr>
            <td style="background-color:#FFDEF0;border-radius:16px 16px 0 0;padding:32px 40px;text-align:center;">
              <img
                src="${SITE_ORIGIN}/logoman.png"
                alt="AutoBNBs"
                width="160"
                style="height:auto;display:block;margin:0 auto;"
              />
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="background-color:#ffffff;padding:40px 40px 32px;border-left:1px solid #f0e6ed;border-right:1px solid #f0e6ed;">

              <h1 style="margin:0 0 8px;font-family:Georgia,serif;font-size:26px;font-weight:700;color:#111827;line-height:1.3;">
                Hi ${escapeHtml(firstName)},
              </h1>
              <p style="margin:0 0 24px;font-size:16px;color:#6b7280;line-height:1.7;">
                Thanks so much for getting in touch with us.
              </p>

              <p style="margin:0 0 20px;font-size:15px;color:#374151;line-height:1.7;">
                We've received your enquiry and our team will review the details you've shared.
                You can expect to hear from us within <strong style="color:#111827;">one business day</strong>.
              </p>

              <p style="margin:0 0 20px;padding:14px 18px;background-color:#FFDEF0;border-radius:12px;font-size:15px;color:#111827;line-height:1.6;">
                You're interested in: <strong>${escapeHtml(interest)}</strong>
              </p>

              <p style="margin:0 0 28px;font-size:15px;color:#374151;line-height:1.7;">
                In the meantime, the best next step is to lock in a free 30-minute discovery call with our team.
                We'll walk you through exactly how AutoBNBs works, what your property could earn on Airbnb,
                and answer any questions you have — no pressure, no obligation.
              </p>

              <!-- CTA Button -->
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" style="padding:8px 0 32px;">
                    <a
                      href="https://calendly.com/wiari-autobnbs/30min"
                      style="display:inline-block;background-color:#111827;color:#ffffff;font-family:Georgia,serif;font-size:16px;font-weight:700;text-decoration:none;padding:16px 36px;border-radius:50px;letter-spacing:0.3px;"
                    >
                      Book Your Free 30-Min Call &rarr;
                    </a>
                  </td>
                </tr>
              </table>

              <!-- Divider -->
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="border-top:1px solid #f0e6ed;padding-top:28px;">

                    <!-- Value props -->
                    <p style="margin:0 0 12px;font-size:14px;font-weight:700;color:#111827;text-transform:uppercase;letter-spacing:0.8px;">
                      Why AutoBNBs?
                    </p>
                    <table width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td style="padding:6px 0;">
                          <table cellpadding="0" cellspacing="0" border="0">
                            <tr>
                              <td style="width:20px;vertical-align:top;padding-top:2px;">
                                <span style="display:inline-block;width:8px;height:8px;background-color:#FFDEF0;border-radius:50%;border:2px solid #111827;"></span>
                              </td>
                              <td style="font-size:14px;color:#374151;line-height:1.6;padding-left:8px;">
                                <strong style="color:#111827;">$0 upfront fees</strong> — we only earn when you earn
                              </td>
                            </tr>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding:6px 0;">
                          <table cellpadding="0" cellspacing="0" border="0">
                            <tr>
                              <td style="width:20px;vertical-align:top;padding-top:2px;">
                                <span style="display:inline-block;width:8px;height:8px;background-color:#FFDEF0;border-radius:50%;border:2px solid #111827;"></span>
                              </td>
                              <td style="font-size:14px;color:#374151;line-height:1.6;padding-left:8px;">
                                We handle <strong style="color:#111827;">everything</strong> — listings, guests, cleaning, pricing
                              </td>
                            </tr>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding:6px 0;">
                          <table cellpadding="0" cellspacing="0" border="0">
                            <tr>
                              <td style="width:20px;vertical-align:top;padding-top:2px;">
                                <span style="display:inline-block;width:8px;height:8px;background-color:#FFDEF0;border-radius:50%;border:2px solid #111827;"></span>
                              </td>
                              <td style="font-size:14px;color:#374151;line-height:1.6;padding-left:8px;">
                                Owners typically earn <strong style="color:#111827;">40% more</strong> than with traditional long-term renting
                              </td>
                            </tr>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding:6px 0;">
                          <table cellpadding="0" cellspacing="0" border="0">
                            <tr>
                              <td style="width:20px;vertical-align:top;padding-top:2px;">
                                <span style="display:inline-block;width:8px;height:8px;background-color:#FFDEF0;border-radius:50%;border:2px solid #111827;"></span>
                              </td>
                              <td style="font-size:14px;color:#374151;line-height:1.6;padding-left:8px;">
                                Properties are typically live on Airbnb <strong style="color:#111827;">within 7–10 days</strong>
                              </td>
                            </tr>
                          </table>
                        </td>
                      </tr>
                    </table>

                  </td>
                </tr>
              </table>

              <!-- Sign off -->
              <p style="margin:28px 0 0;font-size:15px;color:#374151;line-height:1.7;">
                Looking forward to speaking with you soon.
              </p>
              <p style="margin:8px 0 0;font-size:15px;color:#111827;font-weight:700;">
                The AutoBNBs Team
              </p>

            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#111827;border-radius:0 0 16px 16px;padding:28px 40px;text-align:center;">
              <p style="margin:0 0 6px;font-size:13px;color:#9ca3af;">
                AutoBNBs — Short-Term Rental Management
              </p>
              <p style="margin:0 0 6px;font-size:13px;color:#9ca3af;">
                <a href="mailto:contact@autobnbs.com" style="color:#FFDEF0;text-decoration:none;">contact@autobnbs.com</a>
                &nbsp;·&nbsp;
                <a href="tel:+64223682143" style="color:#FFDEF0;text-decoration:none;">022 368 2143</a>
              </p>
              <p style="margin:16px 0 0;font-size:12px;color:#6b7280;">
                You're receiving this because you submitted an enquiry on autobnbs.com.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>

</body>
</html>`;
}

// The enquiry, to our inbox (contact@autobnbs.com). Reply-To is the
// enquirer, so replying answers them directly.
function buildEnquiryEmail(e: { title: string; rows: [string, string][]; message: string; name: string }): { html: string; text: string } {
  const message = escapeHtml(e.message).replace(/\n/g, "<br />");
  const content = `<tr>
  <td style="padding:0 4px;font-family:${FONT};">
    <h1 style="margin:0;font-size:22px;line-height:28px;font-weight:700;color:${INK};">New enquiry: ${escapeHtml(e.title)}</h1>
    <p style="margin:8px 0 0;font-size:15px;line-height:22px;color:${MUTED};">From ${escapeHtml(e.name)}. Hit Reply to answer them.</p>
  </td>
</tr>
<tr>
  <td style="padding:20px 0 0;font-family:${FONT};">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${TINT};border:1px solid ${LINE};border-radius:14px;">
      <tr><td style="padding:20px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          ${e.rows.map(([label, value], i) => detailRow(escapeHtml(label), escapeHtml(value), i === 0)).join("")}
          ${detailRow("Message", message)}
        </table>
      </td></tr>
    </table>
  </td>
</tr>`;
  const text = [
    `New enquiry: ${e.title}`,
    `From ${e.name}. Reply to this email to answer them.`,
    "",
    ...e.rows.map(([l, v]) => `${l}: ${v}`),
    "",
    "Message:",
    e.message,
  ].join("\n");
  return { html: emailShell(`New enquiry from ${e.name}`, content), text };
}

// The public enquiry form (/contact). Abuse checks run first, in this
// order: a per-IP rate limit, a hidden honeypot field, field validation
// (including "What are you interested in?", lib/contact/interest.ts) and
// Cloudflare Turnstile (lib/turnstile.ts). Only once all pass does anything
// get sent: the enquiry to our inbox (through Resend, Reply-To the
// enquirer), then the confirmation email to the address they gave.
const RATE_LIMIT = { windowMs: 60 * 60 * 1000, max: 5 };
const LIMITS = { name: 100, email: 254, phone: 40, address: 300, propertyType: 60, message: 5000 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Fields = Record<keyof typeof LIMITS, string>;

// Vercel sets x-forwarded-for itself, so its first entry is the client.
function clientIp(req: NextRequest): string | null {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null;
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

const fail = (error: string, status: number) => NextResponse.json({ success: false, error }, { status });

export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  if (isRateLimited(`contact:${ip ?? "unknown"}`, RATE_LIMIT)) {
    return fail("Too many enquiries from your connection. Please try again later or email us directly.", 429);
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return fail("Invalid request.", 400);

  // Hidden from people; bots fill it in. They get a normal-looking success
  // and nothing is sent.
  if (text(body.website, 500)) return NextResponse.json({ success: true });

  const fields = Object.fromEntries(
    (Object.keys(LIMITS) as (keyof typeof LIMITS)[]).map((k) => [k, text(body[k], LIMITS[k])])
  ) as Fields;
  const interest = parseInterest(body.interest);
  if (!interest) return fail("Please choose what you're interested in.", 400);
  const option = INTEREST_OPTIONS[interest];
  // The address only matters for management enquiries.
  if (!fields.name || !fields.email || (option.addressRequired && !fields.address)) {
    return fail(
      option.addressRequired ? "Please fill in your name, email and property address." : "Please fill in your name and email.",
      400
    );
  }
  if (!EMAIL_RE.test(fields.email)) return fail("Please enter a valid email address.", 400);

  const captcha = await verifyTurnstile(body.turnstileToken, ip);
  if (!captcha.ok) {
    if (captcha.reason === "not_configured") {
      console.error("Contact form: TURNSTILE_SITE_KEY / TURNSTILE_SECRET_KEY missing in production.");
      return fail("The form isn't available right now. Please email us directly.", 503);
    }
    return fail("Please complete the security check and try again.", 400);
  }

  const plan = interest === "management" ? body.plan : null;
  const planLabel =
    plan === "basic" ? "Basic Plan (15%)"
    : plan === "pro" ? "Pro Plan (20%)"
    : plan === "unsure" ? "Not Sure Yet"
    : "Not selected";

  try {
    // 1. The enquiry, to our inbox. If it can't be sent, they're told to
    //    email us instead (and get no "we've received it" email).
    const name = fields.name.replace(/[\r\n]/g, " ");
    const enquiry = buildEnquiryEmail({
      title: option.title,
      name,
      rows: [
        ["Name", name],
        ["Email", fields.email],
        ["Phone", fields.phone || "Not provided"],
        ["Interested in", option.summary],
        ["Property address", fields.address || "Not provided"],
        ["Property type", fields.propertyType || "Not specified"],
        ...(interest === "management" ? ([["Plan", planLabel]] as [string, string][]) : []),
      ],
      message: fields.message || "No message provided",
    });
    try {
      await sendEmail({
        to: COMPANY.email,
        replyTo: fields.email,
        subject: `New enquiry from ${name.slice(0, 80)}: ${option.title}`,
        html: enquiry.html,
        text: enquiry.text,
        kind: "contact.enquiry",
        label: interest === "host-tools" ? "Host Tools" : "Management",
        audience: "admin",
        category: "essential",
      });
    } catch (err) {
      console.error("Contact form: sending the enquiry failed:", err);
      return fail(`Sorry, your message couldn't be sent. Please email us at ${COMPANY.email}.`, 502);
    }

    // 2. Confirmation email to lead via Resend
    if (process.env.RESEND_API_KEY) {
      try {
        // No line breaks in the subject.
        const firstName = fields.name.split(/\s+/)[0].replace(/[\r\n]/g, "").slice(0, 50);
        const html = buildConfirmationEmail(firstName, option.summary);
        await sendEmail({
          to: fields.email,
          subject: `We've received your enquiry — let's talk, ${firstName}`,
          html,
          text: htmlToText(html),
          kind: "contact.confirmation",
          label: interest === "host-tools" ? "Host Tools" : null,
          audience: "other",
          category: "essential",
        });
      } catch {
        // Non-fatal — form submission still succeeds without confirmation email
      }
    }

    return NextResponse.json({ success: true });
  } catch {
    return fail("Server error", 500);
  }
}
