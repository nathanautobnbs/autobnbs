"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { MIN_PASSWORD_LENGTH } from "@/lib/signup/source";
import { browserSupabase } from "@/lib/supabase/browser";
import PasswordInput from "./PasswordInput";
import { labelClass, spinner, submitClass } from "./styles";

// Reached from the reset email via /auth/callback, which has already
// signed the host in with a recovery session.
export default function ResetPasswordForm() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    browserSupabase()
      .auth.getSession()
      .then(({ data }) => setSignedIn(!!data.session))
      .catch(() => setSignedIn(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Your password needs at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (password !== confirm) {
      setError("Those passwords don't match.");
      return;
    }
    setLoading(true);
    try {
      const { error } = await browserSupabase().auth.updateUser({ password });
      if (error) throw error;
      // "Your password was changed" (best effort: it's changed either way).
      await fetch("/api/account/password-changed", { method: "POST" }).catch(() => {});
      window.location.assign("/dashboard");
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Couldn't change your password. Please try again.");
      setLoading(false);
    }
  };

  if (signedIn === false) {
    return (
      <div className="glass-card rounded-2xl p-8 text-center">
        <p className="text-gray-600 text-sm leading-relaxed mb-5">
          This page needs the link from your password reset email. It may have expired, or been opened in a different
          browser.
        </p>
        <Link href="/forgot-password" className="inline-flex items-center min-h-11 text-sm font-medium text-gray-900 underline">
          Send a new link
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="glass-card rounded-2xl p-8">
      <div className="mb-5">
        <label htmlFor="password" className={labelClass}>
          New password
        </label>
        <PasswordInput
          id="password"
          required
          minLength={MIN_PASSWORD_LENGTH}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <p className="text-gray-400 text-xs mt-1.5">At least {MIN_PASSWORD_LENGTH} characters.</p>
      </div>
      <div className="mb-6">
        <label htmlFor="confirm" className={labelClass}>
          Confirm new password
        </label>
        <PasswordInput
          id="confirm"
          required
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
      </div>

      {error && (
        <p className="mb-4 text-sm text-red-500 text-center" role="alert">
          {error}
        </p>
      )}

      <button type="submit" disabled={loading || signedIn === null} className={submitClass}>
        {loading ? (
          <>
            <span className={spinner} />
            Saving…
          </>
        ) : (
          <>
            Save new password <ArrowRight size={16} />
          </>
        )}
      </button>
    </form>
  );
}
