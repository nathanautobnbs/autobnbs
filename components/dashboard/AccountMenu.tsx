"use client";

import { useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { browserSupabase } from "@/lib/supabase/browser";

// Per-browser leftovers that belong to whoever was logged in.
const SIGN_OUT_CLEARS = ["autobnbs:walkthrough:task"];

// The logged-in host's email and a Log out button, for the dashboard header.
export default function AccountMenu() {
  const [email, setEmail] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    browserSupabase()
      .auth.getSession()
      .then(({ data }) => setEmail(data.session?.user.email ?? null))
      .catch(() => {});
  }, []);

  const signOut = async () => {
    setSigningOut(true);
    try {
      await browserSupabase().auth.signOut();
    } catch (err) {
      // The session cookie is cleared either way; carry on to the login page.
      console.error("Sign out failed:", err);
    }
    for (const key of SIGN_OUT_CLEARS) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Storage blocked: nothing to clear.
      }
    }
    window.location.assign("/login");
  };

  return (
    <div className="flex items-center gap-3">
      {email && <span className="hidden sm:inline text-sm text-gray-500 truncate max-w-[16rem]">{email}</span>}
      <button
        onClick={signOut}
        disabled={signingOut}
        className="inline-flex items-center gap-2 bg-white border border-gray-200 hover:border-gray-900/30 text-gray-900 font-display font-semibold text-sm px-4 min-h-11 rounded-full transition-colors disabled:opacity-60"
      >
        <LogOut size={15} />
        {signingOut ? "Logging out…" : "Log out"}
      </button>
    </div>
  );
}
