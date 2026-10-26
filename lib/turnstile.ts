// Server-only: Cloudflare Turnstile, the bot check on the public contact
// form. TURNSTILE_SITE_KEY (shown to the browser) and TURNSTILE_SECRET_KEY
// come from Cloudflare dashboard > Turnstile > your widget.
//
// Without the keys the check is skipped in development, and fails closed in
// production so the form can't be used unprotected.

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type TurnstileResult = { ok: true } | { ok: false; reason: "not_configured" | "missing" | "failed" };

export function turnstileSiteKey(): string | null {
  return process.env.TURNSTILE_SITE_KEY || null;
}

export async function verifyTurnstile(token: unknown, ip: string | null): Promise<TurnstileResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret || !process.env.TURNSTILE_SITE_KEY) {
    return process.env.NODE_ENV === "production" ? { ok: false, reason: "not_configured" } : { ok: true };
  }
  if (typeof token !== "string" || !token || token.length > 2048) return { ok: false, reason: "missing" };

  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const res = await fetch(VERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(8000) });
    const json = (await res.json()) as { success?: boolean };
    return json.success ? { ok: true } : { ok: false, reason: "failed" };
  } catch (err) {
    console.error("Turnstile verification failed:", err);
    return { ok: false, reason: "failed" };
  }
}
