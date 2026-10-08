import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { formatDate, isISODate } from "@/lib/cleaning/dates";
import { describeTurnover } from "@/lib/cleaning/jobs";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Single line, bounded length — keeps user text out of headers and layout.
const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.replace(/[\r\n]+/g, " ").trim().slice(0, max) : "";

function buildJobEmail(job: {
  cleanerName: string;
  propertyName: string;
  checkout: string;
  nextCheckIn: string | null;
}): string {
  const rows: [string, string][] = [
    ["Property", job.propertyName],
    ["Checkout", formatDate(job.checkout, true)],
    ["Next check-in", job.nextCheckIn ? formatDate(job.nextCheckIn, true) : "None booked yet"],
    ["Turnover window", describeTurnover(job.checkout, job.nextCheckIn)],
  ];
  const sameDay = job.nextCheckIn === job.checkout;

  return `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:0;background-color:#f5eff3;font-family:Georgia,'Times New Roman',serif;">
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f5eff3;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background-color:#ffffff;border-radius:16px;">
          <tr>
            <td style="background-color:#FFDEF0;border-radius:16px 16px 0 0;padding:24px 32px;">
              <p style="margin:0;font-size:20px;font-weight:bold;color:#111827;">New cleaning job</p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;color:#374151;font-size:15px;line-height:1.6;">
              <p style="margin:0 0 16px;">Hi ${escapeHtml(job.cleanerName.split(" ")[0] || "there")},</p>
              <p style="margin:0 0 20px;">Here are the details for your next clean.</p>
              ${
                sameDay
                  ? `<p style="margin:0 0 20px;padding:12px 16px;background-color:#fef2f2;border:1px solid #fecaca;border-radius:10px;color:#991b1b;font-weight:bold;">Same-day turnover: new guests arrive the same day.</p>`
                  : ""
              }
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                ${rows
                  .map(
                    ([label, value]) => `<tr>
                  <td style="padding:8px 0;border-bottom:1px solid #FFDEF0;color:#6b7280;width:45%;">${label}</td>
                  <td style="padding:8px 0;border-bottom:1px solid #FFDEF0;color:#111827;font-weight:bold;">${escapeHtml(value)}</td>
                </tr>`
                  )
                  .join("")}
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:0 32px 28px;color:#9ca3af;font-size:12px;">Sent from AutoBNBs Host Tools.</td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function clientKey(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}

export async function POST(req: NextRequest) {
  if (!process.env.RESEND_API_KEY) {
    return NextResponse.json(
      {
        error:
          "Email isn't set up yet: RESEND_API_KEY is missing on the server. Add it to .env.local and restart the dev server.",
        code: "email_not_configured",
      },
      { status: 503 }
    );
  }

  if (isRateLimited(`cleaning:send:${clientKey(req)}`, { windowMs: 10 * 60 * 1000, max: 20 })) {
    return NextResponse.json({ error: "Too many emails sent. Please try again in a few minutes." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const cleanerName = clean(body?.cleanerName, 100);
  const cleanerEmail = clean(body?.cleanerEmail, 254);
  const propertyName = clean(body?.propertyName, 120);
  const checkout = body?.checkout;
  const nextCheckIn = body?.nextCheckIn ?? null;

  if (!EMAIL_RE.test(cleanerEmail)) {
    return NextResponse.json({ error: "This cleaner doesn't have a valid email address." }, { status: 400 });
  }
  if (!propertyName || !isISODate(checkout) || (nextCheckIn !== null && !isISODate(nextCheckIn))) {
    return NextResponse.json({ error: "Job details are incomplete." }, { status: 400 });
  }

  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: "AutoBNBs <contact@autobnbs.com>",
      to: [cleanerEmail],
      subject: `Cleaning job: ${propertyName}, ${formatDate(checkout)}`,
      html: buildJobEmail({ cleanerName, propertyName, checkout, nextCheckIn }),
    });
    if (error) {
      console.error("Resend rejected cleaning job email:", error.message);
      return NextResponse.json({ error: `Email couldn't be sent: ${error.message}` }, { status: 502 });
    }
  } catch (err) {
    console.error("Cleaning job email failed:", err);
    return NextResponse.json({ error: "Email couldn't be sent. Try again shortly." }, { status: 502 });
  }

  return NextResponse.json({ sent: true });
}
