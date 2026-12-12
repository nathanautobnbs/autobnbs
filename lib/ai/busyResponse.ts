// Server-only: the answer when every AI model is busy (GatewayBusyError).
// The dashboard reads code "ai_busy", shows "Busy, retrying…" and tries
// again after retryAfter seconds (lib/ai/busy.ts).
import { NextResponse } from "next/server";
import { GatewayBusyError } from "./gateway";
import { AI_UNAVAILABLE, NOT_COUNTED } from "./outage";

export const BUSY_CODE = "ai_busy";

export function busyResponse(err: unknown): NextResponse | null {
  if (!(err instanceof GatewayBusyError)) return null;
  return NextResponse.json(
    { error: `${AI_UNAVAILABLE} ${NOT_COUNTED}`, code: BUSY_CODE, retryAfter: err.retryAfter },
    { status: 503, headers: { "Retry-After": String(err.retryAfter) } }
  );
}
