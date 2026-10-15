// The project URL and publishable key, which are safe in the browser: Row
// Level Security is what keeps each host to their own rows.

export class AuthNotConfiguredError extends Error {
  constructor() {
    super("Accounts aren't set up yet: NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is missing.");
  }
}

// Read as literal process.env.NEXT_PUBLIC_… expressions so Next.js inlines
// them into the browser bundle.
export function publicSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

export function requirePublicSupabaseConfig(): { url: string; key: string } {
  const config = publicSupabaseConfig();
  if (!config) throw new AuthNotConfiguredError();
  return config;
}
