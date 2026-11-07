"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { spinner, submitClass } from "./styles";

// Shown in place of the dashboard when the host hasn't agreed to the
// current terms (they've changed since sign-up, or were never recorded).
export default function AcceptTermsForm() {
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/account/terms", { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Couldn't save that. Please try again.");
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Couldn't save that. Please try again.");
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="glass-card rounded-2xl p-8">
      <div className="mb-6 flex items-start gap-1">
        {/* A 44px tap area around the small box. */}
        <label htmlFor="agree" className="-m-3 -mr-1 p-3 shrink-0 cursor-pointer">
          <input
            id="agree"
            name="agree"
            type="checkbox"
            required
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="block mt-0.5 h-5 w-5 rounded border-gray-300 accent-gray-900"
          />
        </label>
        <label htmlFor="agree" className="text-sm text-gray-600 leading-snug">
          I agree to the{" "}
          <Link href="/terms" target="_blank" className="font-medium text-gray-900 underline">
            Terms of Service
          </Link>{" "}
          and{" "}
          <Link href="/privacy" target="_blank" className="font-medium text-gray-900 underline">
            Privacy Policy
          </Link>
          .
        </label>
      </div>

      {error && (
        <p className="mb-4 text-sm text-red-500 text-center" role="alert">
          {error}
        </p>
      )}

      <button type="submit" disabled={loading} className={submitClass}>
        {loading ? (
          <>
            <span className={spinner} />
            Saving…
          </>
        ) : (
          <>
            Continue to dashboard <ArrowRight size={16} />
          </>
        )}
      </button>
    </form>
  );
}
