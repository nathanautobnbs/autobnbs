// Server-only: reads CLEANING_LINK_SECRET. Never import from a client component.
import { createHmac, timingSafeEqual } from "crypto";
import { addDays, isISODate } from "./dates";

// Signed links for the cleaner's "Confirm I'll be there" / "I can't make
// it" buttons and the "Reply" button in chat emails. The cleaner has no
// login, so the token carries what's needed to act and to email the host.
// The HMAC means none of it can be altered (in particular, who the host
// email goes to), and the action and job are part of what's signed, so a
// link can't be reused for another action or a different job: a chat link
// only opens that job's chat, and confirm/decline links can't open it.

export type ResponseAction = "confirm" | "decline" | "chat";

export type ResponsePayload = {
  v: 1;
  action: ResponseAction;
  jobId: string;
  propertyName: string;
  address: string;
  date: string; // YYYY-MM-DD
  time: string | null;
  cleanerName: string;
  cleanerEmail: string;
  hostName: string;
  hostEmail: string;
  exp: number; // unix seconds
};

export class LinkSecretMissingError extends Error {}

function secret(): string {
  const value = process.env.CLEANING_LINK_SECRET;
  if (!value || value.length < 32) {
    throw new LinkSecretMissingError("CLEANING_LINK_SECRET is missing or too short (needs 32+ characters).");
  }
  return value;
}

const sign = (body: string) => createHmac("sha256", secret()).update(body).digest("base64url");

const DAY_SECONDS = 24 * 60 * 60;

// Valid until two days after the clean, and never less than a week from
// sending (so a clean logged for today still gets a usable link).
export function responseExpiry(date: string, now = Date.now()): number {
  const afterClean = Date.parse(`${addDays(date, 3)}T00:00:00Z`) / 1000;
  return Math.max(Math.floor(afterClean), Math.floor(now / 1000) + 7 * DAY_SECONDS);
}

export function signResponseToken(payload: Omit<ResponsePayload, "v">): string {
  const body = Buffer.from(JSON.stringify({ v: 1, ...payload })).toString("base64url");
  return `${body}.${sign(body)}`;
}

export type VerifyResult =
  | { ok: true; payload: ResponsePayload }
  | { ok: false; reason: "invalid" | "expired" };

export function verifyResponseToken(token: string, now = Date.now()): VerifyResult {
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined) return { ok: false, reason: "invalid" };

  const expected = Buffer.from(sign(body));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return { ok: false, reason: "invalid" };
  }

  let payload: ResponsePayload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (
    payload?.v !== 1 ||
    !["confirm", "decline", "chat"].includes(payload.action) ||
    !isISODate(payload.date) ||
    typeof payload.exp !== "number"
  ) {
    return { ok: false, reason: "invalid" };
  }
  if (payload.exp < now / 1000) return { ok: false, reason: "expired" };
  return { ok: true, payload };
}
