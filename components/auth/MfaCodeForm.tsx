"use client";

import { useState } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { verifyCode } from "@/lib/supabase/mfa";
import { browserSupabase } from "@/lib/supabase/browser";
import { inputClass, labelClass, spinner, submitClass } from "./styles";

// The second step of logging in: the 6-digit code from the host's
// authenticator app. Used by the login form and /verify-2fa.
export default function MfaCodeForm({ next }: { next: string }) {
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      await verifyCode(code);
      // A full page load, so the middleware sees the upgraded session.
      window.location.assign(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't check the code.");
      setLoading(false);
    }
  };

  const signOut = async () => {
    await browserSupabase().auth.signOut().catch(() => {});
    window.location.assign("/login");
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="flex items-start gap-3">
        <ShieldCheck size={22} className="shrink-0 text-gray-900 mt-0.5" />
        <p className="text-sm text-gray-600">
          Two-step verification is on for this account. Enter the 6-digit code from your authenticator app.
        </p>
      </div>
      <div>
        <label htmlFor="mfa-code" className={labelClass}>
          Code
        </label>
        <input
          id="mfa-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          required
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="123 456"
          className={`${inputClass} tracking-widest`}
        />
      </div>
      {error && (
        <p className="text-sm text-red-500 text-center" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={loading || code.replace(/\s/g, "").length !== 6} className={submitClass}>
        {loading ? (
          <>
            <span className={spinner} /> Checking…
          </>
        ) : (
          "Verify and continue"
        )}
      </button>
      <p className="text-xs text-gray-500 text-center">
        Lost your phone or authenticator app?{" "}
        <Link href="/contact?interest=host-tools" className="underline hover:text-gray-900">
          Contact support
        </Link>{" "}
        from the email on your account and we&apos;ll check it&apos;s you, then turn two-step verification off so you can
        set it up again.{" "}
        <button type="button" onClick={signOut} className="underline hover:text-gray-900">
          Log out
        </button>
      </p>
    </form>
  );
}
