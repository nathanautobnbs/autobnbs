// Server-only: Supabase clients for route handlers and server components.

import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { publicSupabaseConfig, requirePublicSupabaseConfig } from "./config";

// Acts as the signed-in user (from their session cookies), so RLS applies.
export function serverSupabase(): SupabaseClient {
  const { url, key } = requirePublicSupabaseConfig();
  const cookieStore = cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a server component, which can't set cookies. The
          // middleware refreshes the session, so this is safe to ignore.
        }
      },
    },
  });
}

export type SignedInUser = {
  id: string;
  email: string | null;
  // The user's JWT, for calling PostgREST as them (see supabaseRest).
  accessToken: string;
};

// The verified signed-in user, or null. getClaims() checks the JWT's
// signature, unlike getSession() alone.
export async function getSignedInUser(): Promise<SignedInUser | null> {
  if (!publicSupabaseConfig()) return null;
  const supabase = serverSupabase();
  const { data: claims, error } = await supabase.auth.getClaims();
  if (error || !claims?.claims.sub) return null;
  const { data } = await supabase.auth.getSession();
  if (!data.session) return null;
  return {
    id: claims.claims.sub,
    email: typeof claims.claims.email === "string" ? claims.claims.email : null,
    accessToken: data.session.access_token,
  };
}

// For API routes: the signed-in user, or the 401 to return. The middleware
// already blocks signed-out requests; this is the same check where the
// route needs to know who's asking.
export async function requireUser(): Promise<{ user: SignedInUser } | { error: NextResponse }> {
  const user = await getSignedInUser();
  if (user) return { user };
  return { error: NextResponse.json({ error: "Please log in again.", code: "unauthenticated" }, { status: 401 }) };
}
