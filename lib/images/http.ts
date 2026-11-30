// Server-only helpers shared by the Image Refinery routes.
import { NextResponse, type NextRequest } from "next/server";
import { GatewayBillingError, GatewayNotConfiguredError } from "@/lib/ai/gateway";
import { BytePlusAccountError, MissingApiKeyError } from "@/lib/ai/byteplus";
import { AI_UNAVAILABLE, NOT_COUNTED } from "@/lib/ai/outage";

export function clientKey(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}

export function jpegResponse(jpeg: Buffer, width: number, height: number): NextResponse {
  return new NextResponse(new Uint8Array(jpeg), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "no-store",
      "X-Image-Width": String(width),
      "X-Image-Height": String(height),
    },
  });
}

// AI Gateway and BytePlus account problems (no credit, bad or missing key):
// the host sees "temporarily unavailable" (the admins have been emailed,
// lib/ai/outage.ts). Returns null for anything else, which the route
// handles itself. The routes give the use back before calling this.
export function aiSetupError(err: unknown): NextResponse | null {
  const reason =
    err instanceof GatewayBillingError
      ? "gateway_billing"
      : err instanceof BytePlusAccountError
        ? "byteplus_account"
        : err instanceof MissingApiKeyError
          ? "byteplus_missing"
          : err instanceof GatewayNotConfiguredError
            ? "gateway_missing"
            : null;
  if (!reason) return null;
  return NextResponse.json({ error: `${AI_UNAVAILABLE} ${NOT_COUNTED}`, code: "ai_unavailable", reason }, { status: 503 });
}
