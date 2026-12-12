// Server-only helpers shared by the cleaning API routes.
import { NextResponse, type NextRequest } from "next/server";
import { SITE_ORIGIN } from "@/lib/site";
import { requestOrigin } from "@/lib/supabase/redirects";
import { isSupabaseConfigured } from "./supabase";
import { LinkSecretMissingError, verifyResponseToken, type ResponsePayload } from "./responseToken";

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function clientKey(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}

// Base URL for links in emails. SITE_URL wins; in development the request's
// own origin is fine, but in production the Host header isn't trusted for
// this, so it falls back to the real domain.
export function siteUrl(req: NextRequest): string {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, "");
  // The host the visitor used: req.nextUrl.origin is http://0.0.0.0 when the
  // dev server listens on every interface.
  if (process.env.NODE_ENV !== "production") return requestOrigin(req);
  return SITE_ORIGIN;
}

// "Name <email>" for a Reply-To header, with characters that would break it removed.
export const mailbox = (name: string, email: string) => `${name.replace(/[<>",]/g, "")} <${email}>`;

// Every chat route needs Supabase; this is the shared "not connected" reply.
export function supabaseMissing(): NextResponse | null {
  return isSupabaseConfigured()
    ? null
    : NextResponse.json(
        { error: "Messages aren't connected yet (Supabase keys missing).", code: "not_configured" },
        { status: 503 }
      );
}

// Verifies a cleaner's chat link. Only "chat" tokens are accepted here.
export function verifyChatToken(token: unknown): { payload: ResponsePayload } | { error: NextResponse } {
  try {
    const result = verifyResponseToken(typeof token === "string" ? token : "");
    if (result.ok && result.payload.action === "chat") return { payload: result.payload };
    const expired = !result.ok && result.reason === "expired";
    return {
      error: NextResponse.json(
        {
          error: expired
            ? "This link has expired. Ask your host to send you a new message."
            : "This link isn't valid. Please use the Reply button in your email.",
          code: expired ? "expired" : "invalid",
        },
        { status: expired ? 410 : 400 }
      ),
    };
  } catch (err) {
    if (!(err instanceof LinkSecretMissingError)) throw err;
    console.error(err.message);
    return { error: NextResponse.json({ error: "This link can't be checked right now." }, { status: 503 }) };
  }
}
