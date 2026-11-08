// Server-only: the answer when every AI model is busy (GatewayBusyError).
// The dashboard reads code "ai_busy", shows "Busy, retrying…" and tries
// again after retryAfter seconds (lib/ai/busy.ts).
import { NextResponse } from "next/server";
import { GatewayBusyError } from "./gateway";

export const BUSY_CODE = "ai_busy";

export function busyResponse(err: unknown): NextResponse | null {
  if (!(err instanceof GatewayBusyError)) return null;
  return NextResponse.json(
    { error: "The AI service is busy. Retrying shortly.", code: BUSY_CODE, retryAfter: err.retryAfter },
    { status: 503, headers: { "Retry-After": String(err.retryAfter) } }
  );
}
