// Where to send someone after logging in. Only same-site paths are
// allowed, so a crafted ?next= link can't bounce a host to another site.
export function safeNext(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

// The callback URL Supabase sends people back to after Google sign-in, an
// email confirmation or a password reset link. It has to be listed under
// Authentication > URL Configuration > Redirect URLs.
// termsVersion: the terms the host just agreed to on the sign-up form, for
// the callback to save on their profile (Google sign-up can't send it in
// the user's metadata the way email sign-up does).
export function authCallbackUrl(next: string, termsVersion?: string): string {
  const terms = termsVersion ? `&terms=${encodeURIComponent(termsVersion)}` : "";
  return `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}${terms}`;
}
