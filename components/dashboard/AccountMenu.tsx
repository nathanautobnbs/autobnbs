"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LogOut, UserRound } from "lucide-react";
import { browserSupabase } from "@/lib/supabase/browser";
import { DEMO_DASHBOARD, isDemoDashboard } from "@/lib/dashboardPath";

// Per-browser leftovers that belong to whoever was logged in.
const SIGN_OUT_CLEARS = ["autobnbs:walkthrough:task"];

// The logged-in host's email, and logging out (to /login).
export function useAccount() {
  const [email, setEmail] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    browserSupabase()
      .auth.getSession()
      .then(({ data }) => setEmail(data.session?.user.email ?? null))
      .catch(() => {});
  }, []);

  const signOut = useCallback(async () => {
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
    // The demo account is made up: "logging out" just starts the demo again.
    window.location.assign(isDemoDashboard() ? DEMO_DASHBOARD : "/login");
  }, []);

  return { email, signOut, signingOut };
}

// "KW" from "kiri.walsh@…", "K" from "kiri@…".
export function initialsOf(email: string | null): string {
  const local = (email ?? "").split("@")[0];
  const parts = local.split(/[._\-+\s]+/).filter(Boolean);
  const letters = parts.length >= 2 ? parts[0][0] + parts[1][0] : local.slice(0, 1);
  return letters.toUpperCase() || "?";
}

// The logged-in host's email and a Log out button (the subscribe page).
export default function AccountMenu() {
  const { email, signOut, signingOut } = useAccount();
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

// The dashboard top bar's avatar: the host's initials, opening a menu with
// their email, Account and Log out.
export function UserMenu({ onAccount }: { onAccount: () => void }) {
  const { email, signOut, signingOut } = useAccount();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Your account"
        className="w-10 h-10 rounded-full bg-gray-900 text-white font-display font-bold text-sm flex items-center justify-center hover:bg-gray-800"
      >
        {initialsOf(email)}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-2 z-40 w-64 rounded-2xl border border-gray-200 bg-white shadow-xl p-2">
          {email && <p className="px-3 py-2 text-xs text-gray-500 truncate border-b border-gray-100 mb-1">{email}</p>}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onAccount();
            }}
            className="w-full flex items-center gap-2.5 px-3 min-h-11 rounded-xl text-sm text-gray-900 hover:bg-gray-100 text-left"
          >
            <UserRound size={16} /> Account
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={signOut}
            disabled={signingOut}
            className="w-full flex items-center gap-2.5 px-3 min-h-11 rounded-xl text-sm text-gray-900 hover:bg-gray-100 text-left disabled:opacity-60"
          >
            <LogOut size={16} /> {signingOut ? "Logging out…" : "Log out"}
          </button>
        </div>
      )}
    </div>
  );
}
