// Server-only: Vercel calls cron routes with "Authorization: Bearer
// $CRON_SECRET" (vercel.json). Those routes are public otherwise, so this
// check is what protects them.
import { timingSafeEqual } from "crypto";
import type { NextRequest } from "next/server";

export function isCronRequest(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
