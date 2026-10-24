"use client";

import { useState } from "react";
import { browserSupabase } from "@/lib/supabase/browser";
import { authCallbackUrl } from "@/lib/supabase/redirects";
import { spinner } from "./styles";

// Sends the host to Google, then back through /auth/callback to `next`.
// canStart, if given, runs first; returning false stops here (the signup
// form uses it to require agreeing to the terms). termsVersion: the terms
// the host has agreed to, saved on their profile by /auth/callback.
export default function GoogleButton({
  next = "/dashboard",
  label = "Continue with Google",
  onError,
  canStart,
  termsVersion,
}: {
  next?: string;
  label?: string;
  onError: (message: string) => void;
  canStart?: () => boolean;
  termsVersion?: string;
}) {
  const [loading, setLoading] = useState(false);

  const signIn = async () => {
    if (canStart && !canStart()) return;
    setLoading(true);
    onError("");
    try {
      const { error } = await browserSupabase().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: authCallbackUrl(next, termsVersion) },
      });
      if (error) throw error;
      // The browser is now on its way to Google.
    } catch (err) {
      console.error("Google sign-in failed:", err);
      onError(err instanceof Error && err.message ? err.message : "Google sign-in isn't available right now.");
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={signIn}
      disabled={loading}
      className="w-full inline-flex items-center justify-center gap-3 bg-white border border-gray-200 hover:border-gray-900/30 text-gray-900 font-display font-semibold text-sm px-6 py-3.5 rounded-full shadow-sm hover:shadow-md transition-all duration-200 disabled:opacity-70 disabled:cursor-not-allowed"
    >
      {loading ? <span className={spinner} /> : <GoogleLogo />}
      {label}
    </button>
  );
}

export function OrDivider() {
  return (
    <div className="flex items-center gap-3 my-6 text-gray-400 text-xs uppercase tracking-widest">
      <span className="flex-1 h-px bg-gray-200" />
      or
      <span className="flex-1 h-px bg-gray-200" />
    </div>
  );
}

function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
