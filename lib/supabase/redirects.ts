// Where to send someone after logging in. Only same-site paths are
// allowed, so a crafted ?next= link can't bounce a host to another site.
export function safeNext(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

// The callback URL Supabase sends people back to after Google sign-in, an
// email confirmation or a password reset link. It has to be listed under
// Authentication > URL Configuration > Redirect URLs.
export function authCallbackUrl(next: string): string {
  return `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
}
