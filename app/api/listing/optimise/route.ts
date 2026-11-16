import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { ownedPropertyName, recordActivity, toolLink } from "@/lib/activity/record";
import { GatewayBillingError, GatewayBusyError, GatewayNotConfiguredError } from "@/lib/ai/gateway";
import { busyResponse } from "@/lib/ai/busyResponse";
import { SectionCheckError, optimiseListing, regenerateSection } from "@/lib/listing/sections";
import {
  INPUT_LIMITS,
  LISTING_FIELDS,
  SECTION_IDS,
  TONES,
  cleanAmenities,
  type CurrentListing,
  type ListingInput,
  type SectionId,
  type SectionOutcome,
  type Tone,
} from "@/lib/listing/types";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";
import { requireSubscriber } from "@/lib/billing/entitlement";
import { refundUsage, takeUsage } from "@/lib/billing/serverUsage";
import { LISTING_SECTIONS_PER_OPTIMISATION } from "@/lib/billing/usageLimits";

export const runtime = "nodejs";
export const maxDuration = 120;

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

// A full optimisation (no `section`), or one regenerated section. Usage is
// counted in fifths of an optimisation: a full run takes five units, a
// regenerate one. Sections that fail are given back, so regenerating a
// failed one costs nothing extra.
export async function POST(req: NextRequest) {
  const auth = await requireSubscriber();
  if ("error" in auth) return auth.error;
  // A full run is up to four model calls, so keep this fairly tight.
  if (isRateLimited(`listing:optimise:${auth.user.id}`, { windowMs: 10 * 60 * 1000, max: 20 })) {
    return NextResponse.json({ error: "Too many requests. Please try again in a few minutes." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const raw = body?.input ?? {};
  const input: ListingInput = {
    title: text(raw.title, INPUT_LIMITS.title),
    description: text(raw.description, INPUT_LIMITS.description),
    amenities: Array.isArray(raw.amenities) ? cleanAmenities(raw.amenities) : [],
    propertyType: text(raw.propertyType, INPUT_LIMITS.propertyType),
    location: text(raw.location, INPUT_LIMITS.location),
    suits: text(raw.suits, INPUT_LIMITS.suits),
    tone: TONES.includes(raw.tone) ? (raw.tone as Tone) : null,
  };
  if (!input.title && !input.description) {
    return NextResponse.json({ error: "Paste at least your title or description." }, { status: 400 });
  }

  const section: SectionId | null = body?.section == null ? null : SECTION_IDS.includes(body.section) ? body.section : null;
  if (body?.section != null && !section) return NextResponse.json({ error: "Unknown section." }, { status: 400 });
  const rawCurrent = body?.current ?? {};
  const current = {
    title: text(rawCurrent.title, INPUT_LIMITS.title),
    ...Object.fromEntries(LISTING_FIELDS.map((f) => [f, text(rawCurrent[f], INPUT_LIMITS.currentField)])),
  } as CurrentListing;
  // The selling points on screen, so a regenerate gives a different set.
  const previousPoints = Array.isArray(body?.previousPoints)
    ? body.previousPoints.filter((p: unknown): p is string => typeof p === "string").slice(0, 5).map((p: string) => p.slice(0, 100))
    : [];

  const units = section ? 1 : LISTING_SECTIONS_PER_OPTIMISATION;
  let taken;
  try {
    taken = await takeUsage(auth.user.id, "listing", units);
  } catch (err) {
    console.error("Counting Listing Optimiser usage failed:", err);
    return NextResponse.json({ error: "Couldn't start the optimisation. Please try again." }, { status: 502 });
  }
  if ("error" in taken) return taken.error;

  let settled: Partial<Record<SectionId, PromiseSettledResult<unknown>>>;
  let refund: number;
  if (section) {
    settled = { [section]: await regenerateSection(section, input, current, previousPoints).then(
      (value) => ({ status: "fulfilled", value }) as const,
      (reason) => ({ status: "rejected", reason }) as const
    ) };
    refund = settled[section]!.status === "rejected" ? 1 : 0;
  } else {
    settled = await optimiseListing(input);
    // One unit for the title and one per description field (the selling
    // points and review are included). A failed review or set of selling
    // points gives one back, so regenerating it is free.
    const failed = (id: SectionId) => settled[id]!.status === "rejected";
    refund = Math.min(
      units,
      (failed("titles") ? 1 : 0) +
        (failed("summary") ? LISTING_FIELDS.length : 0) +
        (failed("review") ? 1 : 0) +
        (failed("sellingPoints") ? 1 : 0)
    );
  }
  await refundUsage(taken.ticket, refund);

  const failures = Object.values(settled).flatMap((s) => (s?.status === "rejected" ? [s.reason] : []));
  if (failures.some((e) => e instanceof GatewayNotConfiguredError)) {
    return NextResponse.json(
      { error: "The Listing Optimiser isn't set up yet: AI_GATEWAY_API_KEY is missing on the server." },
      { status: 503 }
    );
  }
  const billing = failures.find((e) => e instanceof GatewayBillingError);
  if (billing) return NextResponse.json({ error: (billing as Error).message, code: "gateway_billing" }, { status: 503 });
  // Nothing came back because every model was busy (usage already given
  // back): the dashboard shows "Busy, retrying…" and sends it again.
  const busy = failures.find((e) => e instanceof GatewayBusyError);
  if (busy && failures.length === Object.keys(settled).length) return busyResponse(busy)!;

  const results: Partial<Record<SectionId, SectionOutcome<SectionId>>> = {};
  for (const [id, s] of Object.entries(settled) as [SectionId, PromiseSettledResult<unknown>][]) {
    if (s.status === "fulfilled") {
      results[id] = { ok: true, data: s.value } as SectionOutcome<SectionId>;
    } else {
      console.error(`Listing Optimiser "${id}" failed:`, s.reason);
      // Our own checks have friendly messages; gateway/network errors don't.
      results[id] =
        s.reason instanceof GatewayBusyError
          ? { ok: false, error: "The AI service is busy.", busy: true }
          : {
              ok: false,
              error: s.reason instanceof SectionCheckError ? s.reason.message : "This section couldn't be generated. Try regenerating.",
            };
    }
  }
  // A full optimisation that produced something goes in the activity feed.
  if (!section && Object.values(results).some((r) => r?.ok)) {
    const name = await ownedPropertyName(auth.user.id, body?.propertyId);
    if (name) {
      await recordActivity({
        userId: auth.user.id,
        propertyId: body.propertyId,
        type: "listing.optimised",
        title: `Listing optimised for ${name}`,
        link: toolLink("listing", body.propertyId),
        key: `listing.optimised:${randomUUID()}`,
      });
    }
  }
  return NextResponse.json({ results });
}
