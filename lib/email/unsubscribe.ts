// Server-only: one-click unsubscribe links for optional emails (the
// newsletter's "New issue" email), so a host can stop them without logging
// in. The link only names the host and the email type, signed; it doesn't
// expire (unsubscribe links should always work). /email/unsubscribe shows a
// button that POSTs it to /api/email/unsubscribe.
import { createHmac, timingSafeEqual } from "node:crypto";
import { supabaseRest } from "@/lib/cleaning/supabase";
import { isOptionalEmail, type OptionalEmail } from "./categories";
import { emailSettings } from "./send";

function key(): Buffer {
  const secret = process.env.CLEANING_LINK_SECRET;
  if (!secret || secret.length < 32) throw new Error("CLEANING_LINK_SECRET is missing or too short.");
  return createHmac("sha256", secret).update("email-unsubscribe").digest();
}

const sign = (body: string) => createHmac("sha256", key()).update(body).digest("base64url");

export function unsubscribeToken(userId: string, category: OptionalEmail): string {
  const body = Buffer.from(JSON.stringify({ u: userId, c: category })).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function unsubscribeUrl(siteUrl: string, userId: string, category: OptionalEmail): string {
  return `${siteUrl.replace(/\/+$/, "")}/email/unsubscribe?token=${encodeURIComponent(unsubscribeToken(userId, category))}`;
}

export function readUnsubscribeToken(token: unknown): { userId: string; category: OptionalEmail } | null {
  if (typeof token !== "string" || token.length > 500) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { u, c } = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { u?: unknown; c?: unknown };
    if (typeof u !== "string" || !/^[0-9a-f-]{36}$/i.test(u) || typeof c !== "string" || !isOptionalEmail(c)) return null;
    return { userId: u, category: c };
  } catch {
    return null;
  }
}

// Turns one optional email off, keeping the host's other settings (as
// Account settings > Email settings does).
export async function turnOffEmail(userId: string, category: OptionalEmail): Promise<void> {
  const current = await emailSettings(userId);
  const next: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(current)) if (isOptionalEmail(k) && v === false) next[k] = false;
  next[category] = false;
  await supabaseRest(`profiles?id=eq.${userId}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ email_settings: next }),
  });
}
