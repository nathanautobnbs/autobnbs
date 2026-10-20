// Server-only helpers shared by the Image Refinery routes.
import { NextResponse, type NextRequest } from "next/server";
import { GatewayBillingError, GatewayNotConfiguredError } from "@/lib/ai/gateway";
import { BytePlusAccountError, MissingApiKeyError } from "@/lib/ai/byteplus";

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

// Turns AI Gateway and BytePlus account problems into clear messages. Returns null for
// anything else, which the route handles itself.
export function aiSetupError(err: unknown): NextResponse | null {
  if (err instanceof GatewayBillingError) {
    return NextResponse.json({ error: err.message, code: "gateway_billing" }, { status: 503 });
  }
  if (err instanceof BytePlusAccountError) {
    return NextResponse.json({ error: err.message, code: "byteplus_account" }, { status: 503 });
  }
  if (err instanceof MissingApiKeyError) {
    return NextResponse.json(
      { error: "AI enhance isn't set up yet: BYTEPLUS_API_KEY is missing on the server.", code: "byteplus_missing" },
      { status: 503 }
    );
  }
  if (err instanceof GatewayNotConfiguredError) {
    return NextResponse.json(
      { error: "AI isn't set up yet: AI_GATEWAY_API_KEY is missing on the server.", code: "gateway_missing" },
      { status: 503 }
    );
  }
  return null;
}
