import { NextRequest, NextResponse } from "next/server";
import { GatewayBillingError, GatewayNotConfiguredError } from "@/lib/listing/gateway";
import { generateSection } from "@/lib/listing/sections";
import {
  INPUT_LIMITS,
  SECTION_IDS,
  TONES,
  type ListingInput,
  type SectionId,
  type SectionOutcome,
  type Tone,
} from "@/lib/listing/types";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";
export const maxDuration = 120;

function clientKey(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

// Generates the requested Listing Optimiser sections (all five by default,
// or just one for "Regenerate") in parallel. Each section succeeds or
// fails on its own, so one bad section doesn't sink the rest.
export async function POST(req: NextRequest) {
  // Each request is up to five model calls, so keep this fairly tight.
  if (isRateLimited(`listing:optimise:${clientKey(req)}`, { windowMs: 10 * 60 * 1000, max: 20 })) {
    return NextResponse.json({ error: "Too many requests. Please try again in a few minutes." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const raw = body?.input ?? {};
  const input: ListingInput = {
    title: text(raw.title, INPUT_LIMITS.title),
    description: text(raw.description, INPUT_LIMITS.description),
    amenities: text(raw.amenities, INPUT_LIMITS.amenities),
    propertyType: text(raw.propertyType, INPUT_LIMITS.propertyType),
    location: text(raw.location, INPUT_LIMITS.location),
    suits: text(raw.suits, INPUT_LIMITS.suits),
    tone: TONES.includes(raw.tone) ? (raw.tone as Tone) : null,
  };
  if (!input.title && !input.description) {
    return NextResponse.json({ error: "Paste at least your title or description." }, { status: 400 });
  }

  const requested: SectionId[] = Array.isArray(body?.sections)
    ? SECTION_IDS.filter((id) => body.sections.includes(id))
    : [...SECTION_IDS];
  if (requested.length === 0) return NextResponse.json({ error: "No sections requested." }, { status: 400 });

  const settled = await Promise.allSettled(requested.map((id) => generateSection(id, input)));

  if (settled.some((s) => s.status === "rejected" && s.reason instanceof GatewayNotConfiguredError)) {
    return NextResponse.json(
      { error: "The Listing Optimiser isn't set up yet: AI_GATEWAY_API_KEY is missing on the server." },
      { status: 503 }
    );
  }
  if (settled.some((s) => s.status === "rejected" && s.reason instanceof GatewayBillingError)) {
    return NextResponse.json(
      {
        error:
          "The AI service isn't active yet: Vercel's AI Gateway needs a credit card on the Vercel account. Add one under AI Gateway in the Vercel dashboard, then try again.",
        code: "gateway_billing",
      },
      { status: 503 }
    );
  }

  const results: Partial<Record<SectionId, SectionOutcome<SectionId>>> = {};
  requested.forEach((id, i) => {
    const s = settled[i];
    if (s.status === "fulfilled") {
      results[id] = { ok: true, data: s.value };
    } else {
      console.error(`Listing Optimiser "${id}" failed:`, s.reason);
      const message = s.reason instanceof Error ? s.reason.message : "";
      // Our own checks have friendly messages; gateway/network errors don't.
      results[id] = {
        ok: false,
        error: /Try regenerating|within \d+ characters/.test(message) ? message : "This section couldn't be generated. Try regenerating.",
      };
    }
  });

  return NextResponse.json({ results });
}
