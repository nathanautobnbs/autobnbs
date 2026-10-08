import { formatDate, formatTime } from "./dates";
import { describeTurnover } from "./jobs";

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Single line, bounded length — keeps user text out of headers and layout.
export const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.replace(/[\r\n]+/g, " ").trim().slice(0, max) : "";

// Like clean(), but keeps line breaks (collapsing blank-line runs).
export const cleanMultiline = (value: unknown, max: number) =>
  typeof value === "string"
    ? value.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max)
    : "";

const mapsUrl = (address: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

export function buildJobEmail(job: {
  cleanerName: string;
  propertyName: string;
  address: string;
  notes: string;
  kind: "ical" | "manual";
  date: string; // checkout date for iCal jobs
  time: string | null;
  jobNote: string;
  nextCheckIn: string | null;
}): string {
  const manual = job.kind === "manual";
  // Values are HTML, so everything user-supplied is escaped here.
  const rows: [string, string][] = [
    ["Property", escapeHtml(job.propertyName)],
    ...(job.address
      ? ([
          [
            "Address",
            `<a href="${escapeHtml(mapsUrl(job.address))}" style="color:#111827;">${escapeHtml(job.address)}</a>`,
          ],
        ] as [string, string][])
      : []),
    [manual ? "Clean on" : "Checkout", formatDate(job.date, true)],
    ...(job.time ? ([["Time", formatTime(job.time)]] as [string, string][]) : []),
    ...(job.jobNote ? ([["This clean", escapeHtml(job.jobNote)]] as [string, string][]) : []),
    ["Next check-in", job.nextCheckIn ? formatDate(job.nextCheckIn, true) : "None booked yet"],
    // A turnover window only applies to a checkout clean.
    ...(manual
      ? []
      : ([["Turnover window", describeTurnover(job.date, job.nextCheckIn)]] as [string, string][])),
  ];
  const sameDay = !manual && job.nextCheckIn === job.date;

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
                  <td style="padding:8px 0;border-bottom:1px solid #FFDEF0;color:#111827;font-weight:bold;">${value}</td>
                </tr>`
                  )
                  .join("")}
              </table>
              ${
                job.notes
                  ? `<p style="margin:24px 0 6px;color:#6b7280;">Notes from your host</p>
              <p style="margin:0;padding:12px 16px;background-color:#FFF7FB;border:1px solid #FFDEF0;border-radius:10px;color:#111827;">${escapeHtml(job.notes).replace(/\n/g, "<br />")}</p>`
                  : ""
              }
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
