// Server-only: Supabase Auth's admin API, with SUPABASE_SECRET_KEY. Never
// import from a client component.
import { createClient } from "@supabase/supabase-js";
import { SupabaseNotConfiguredError } from "@/lib/cleaning/supabase";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function config() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  const secret = process.env.SUPABASE_SECRET_KEY;
  const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !secret || !publishable) {
    throw new SupabaseNotConfiguredError("NEXT_PUBLIC_SUPABASE_URL, the publishable key or SUPABASE_SECRET_KEY is missing.");
  }
  return { url, secret, publishable };
}

async function adminUser(userId: string, init: RequestInit): Promise<void> {
  if (!UUID_RE.test(userId)) throw new Error("Invalid user id.");
  const { url, secret } = config();
  const res = await fetch(`${url}/auth/v1/admin/users/${userId}`, {
    ...init,
    headers: { apikey: secret, Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Supabase admin ${init.method} user failed (${res.status}): ${body.slice(0, 200)}`);
  }
}

// Deletes the login. Every table keyed to the user cascades with it.
export function deleteAuthUser(userId: string): Promise<void> {
  return adminUser(userId, { method: "DELETE" });
}

// Whether this is the user's current password: signs in with a throwaway
// client that keeps no session, then signs that one session out again.
// Returns "rate_limited" when Supabase is throttling sign-ins.
// captchaToken: from the form's Turnstile check, which Supabase verifies
// once its CAPTCHA protection is on.
export async function checkPassword(
  userId: string,
  email: string,
  password: string,
  captchaToken?: string
): Promise<boolean | "rate_limited" | "captcha_failed"> {
  const { url, publishable } = config();
  const client = createClient(url, publishable, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password, options: captchaToken ? { captchaToken } : undefined });
  if (error) {
    if (error.code === "captcha_failed") return "captcha_failed";
    if (error.code === "invalid_credentials") return false;
    if (error.status === 429 || error.code === "over_request_rate_limit") return "rate_limited";
    throw error;
  }
  // Only this check's session: "local" leaves the host's others alone.
  await client.auth.signOut({ scope: "local" }).catch(() => {});
  return data.user?.id === userId;
}
