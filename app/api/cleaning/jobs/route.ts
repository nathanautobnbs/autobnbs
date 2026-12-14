import { NextRequest, NextResponse } from "next/server";
import { requireSubscriber } from "@/lib/billing/entitlement";
import { isISODate, isTime } from "@/lib/cleaning/dates";
import { siteUrl } from "@/lib/cleaning/http";
import { clean } from "@/lib/cleaning/jobEmail";
import { nextCheckInAfter } from "@/lib/cleaning/jobs";
import { isSupabaseConfigured } from "@/lib/cleaning/supabase";
import {
  EmailError,
  SendBlockedError,
  checkSuggestion,
  acceptSuggestion,
  cancelJob,
  confirmJob,
  hostContext,
  sendJob,
  sendToOther,
  settleCalendarCleans,
  updateJob,
} from "@/lib/cleaning/server/engine";
import { DuplicateJobError, insertJob, isUuid } from "@/lib/cleaning/server/store";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

const JOB_KEY_RE = /^[\w:-]{1,120}$/;
const duration = (v: unknown) => (Number.isInteger(v) && (v as number) >= 15 && (v as number) <= 1440 ? (v as number) : undefined);

// The host's actions on a clean, all checked against their own data:
//   create  { propertyId, id, date, time?, durationMinutes?, cleanerId?, note?, send? }  a clean they add
//   update  { jobId, date?, time?, durationMinutes?, cleanerId?, note?, agreed? }  (null resets to
//           the property's; agreed: already agreed with the cleaner, so it's confirmed)
//   confirm { jobId }  mark it confirmed (agreed with the cleaner by phone or chat)
//   accept_suggestion { jobId, force? }  move it to the time the cleaner suggested, confirmed.
//                     Without force, a 409 { code: "warnings", warnings } first if it won't
//                     finish before the next check-in or clashes (the host then accepts anyway).
//   cancel  { jobId }  (emails the cleaner if it was sent)
//   send    { jobId, cleanerId? }  (to its cleaner, or another one: the backup)
//   calendar_cleans { propertyId, decision: "cancel" | "keep" }  after the
//           calendar link was replaced or removed (engine settleCalendarCleans)
export async function POST(req: NextRequest) {
  const auth = await requireSubscriber();
  if ("error" in auth) return auth.error;
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "The scheduler isn't set up yet." }, { status: 503 });
  if (isRateLimited(`cleaning:jobs:${auth.user.id}`, { windowMs: 10 * 60 * 1000, max: 120 })) {
    return NextResponse.json({ error: "Too many changes at once. Please try again in a few minutes." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const action = body?.action;
  const ctx = await hostContext(auth.user.id, siteUrl(req));
  const cleanerOk = (id: unknown) => id === null || (isUuid(id) && !!ctx.cleaners[id]);

  try {
    if (action === "create") {
      const property = ctx.properties.find((p) => p.id === body.propertyId);
      if (!property) return NextResponse.json({ error: "Unknown property." }, { status: 404 });
      if (!isUuid(body.id) || !isISODate(body.date)) return NextResponse.json({ error: "Job details are incomplete." }, { status: 400 });
      if (body.time != null && !isTime(body.time)) return NextResponse.json({ error: "Pick a valid time." }, { status: 400 });
      if (body.cleanerId != null && !cleanerOk(body.cleanerId)) return NextResponse.json({ error: "Unknown cleaner." }, { status: 400 });
      const row = await insertJob(ctx, {
        job_key: `manual:${body.id}`,
        property_id: property.id,
        source: "manual",
        date: body.date,
        start_time: body.time ?? null,
        duration_minutes: duration(body.durationMinutes) ?? null,
        cleaner_id: body.cleanerId ?? null,
        note: clean(body.note, 1000),
        next_check_in: nextCheckInAfter(ctx.bookings[property.id] ?? [], body.date, null),
      });
      const updated = body.send === true ? await sendJob(ctx, row, { variant: "new" }) : row;
      return NextResponse.json({ jobId: updated.job_key });
    }

    if (action === "calendar_cleans") {
      const property = ctx.properties.find((p) => p.id === body.propertyId);
      if (!property) return NextResponse.json({ error: "Unknown property." }, { status: 404 });
      if (body.decision !== "cancel" && body.decision !== "keep") return NextResponse.json({ error: "Cancel or keep?" }, { status: 400 });
      const count = await settleCalendarCleans(ctx, property, body.decision);
      return NextResponse.json({ count, decision: body.decision });
    }

    if (!JOB_KEY_RE.test(body?.jobId ?? "")) return NextResponse.json({ error: "Unknown job." }, { status: 400 });
    const row = ctx.rows.find((r) => r.job_key === body.jobId);
    if (!row) return NextResponse.json({ error: "Unknown job." }, { status: 404 });

    if (action === "update") {
      if (row.status !== "scheduled") return NextResponse.json({ error: "This clean is cancelled." }, { status: 409 });
      const patch: Parameters<typeof updateJob>[2] = {};
      if (body.date !== undefined) {
        if (!isISODate(body.date)) return NextResponse.json({ error: "Pick a valid date." }, { status: 400 });
        patch.date = body.date;
      }
      if (body.time !== undefined) {
        if (body.time !== null && !isTime(body.time)) return NextResponse.json({ error: "Pick a valid time." }, { status: 400 });
        patch.start_time = body.time;
      }
      if (body.durationMinutes !== undefined) {
        if (body.durationMinutes !== null && duration(body.durationMinutes) === undefined) {
          return NextResponse.json({ error: "The clean has to take between 15 minutes and 24 hours." }, { status: 400 });
        }
        patch.duration_minutes = body.durationMinutes;
      }
      if (body.cleanerId !== undefined) {
        if (!cleanerOk(body.cleanerId)) return NextResponse.json({ error: "Unknown cleaner." }, { status: 400 });
        patch.cleaner_id = body.cleanerId;
      }
      if (body.note !== undefined) patch.note = clean(body.note, 1000);
      const updated = await updateJob(ctx, row, patch, { agreed: body.agreed === true });
      return NextResponse.json({ jobId: updated.row.job_key, emailed: updated.emailed });
    }

    if (action === "confirm" || action === "accept_suggestion") {
      if (row.status !== "scheduled") return NextResponse.json({ error: "This clean is cancelled." }, { status: 409 });
      if (action === "accept_suggestion") {
        const check = await checkSuggestion(ctx, row);
        if (check.blocked) return NextResponse.json({ error: check.blocked, code: "blocked" }, { status: 409 });
        if (check.warnings.length && body.force !== true) {
          return NextResponse.json({ error: check.warnings.join(" "), code: "warnings", warnings: check.warnings }, { status: 409 });
        }
      }
      const updated = action === "confirm" ? await confirmJob(ctx, row, "marked") : await acceptSuggestion(ctx, row);
      return NextResponse.json({ jobId: updated.row.job_key, emailed: updated.emailed });
    }

    if (action === "cancel") {
      if (row.status !== "scheduled") return NextResponse.json({ jobId: row.job_key });
      await cancelJob(ctx, row, "host");
      return NextResponse.json({ jobId: row.job_key });
    }

    if (action === "send") {
      if (row.status !== "scheduled") return NextResponse.json({ error: "This clean is cancelled." }, { status: 409 });
      const cleanerId = body.cleanerId;
      if (cleanerId !== undefined && cleanerId !== null && !cleanerOk(cleanerId)) {
        return NextResponse.json({ error: "Unknown cleaner." }, { status: 400 });
      }
      const updated =
        cleanerId && cleanerId !== row.cleaner_id ? await sendToOther(ctx, row, cleanerId) : await sendJob(ctx, row, { variant: "new" });
      return NextResponse.json({ jobId: updated.job_key, sentAt: updated.sent_at });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    if (err instanceof DuplicateJobError) return NextResponse.json({ error: err.message }, { status: 409 });
    if (err instanceof SendBlockedError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.code === "usage_limit" ? 403 : 400 });
    }
    if (err instanceof EmailError) return NextResponse.json({ error: err.message }, { status: 502 });
    console.error(`Cleaning job ${String(action)} for ${auth.user.id} failed:`, err);
    return NextResponse.json({ error: "That didn't work. Please try again shortly." }, { status: 502 });
  }
}
