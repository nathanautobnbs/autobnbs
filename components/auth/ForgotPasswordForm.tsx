"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, MailCheck } from "lucide-react";
import { browserSupabase } from "@/lib/supabase/browser";
import { authCallbackUrl } from "@/lib/supabase/redirects";
import { inputClass, labelClass, spinner, submitClass } from "./styles";
import TurnstileWidget, { useTurnstileRequired, type TurnstileHandle } from "../TurnstileWidget";

export default function ForgotPasswordForm({ initialError = "" }: { initialError?: string }) {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(initialError);
  const [sent, setSent] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const turnstile = useRef<TurnstileHandle>(null);
  const captchaRequired = useTurnstileRequired();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const { error } = await browserSupabase().auth.resetPasswordForEmail(email.trim(), {
        redirectTo: authCallbackUrl("/reset-password"),
        captchaToken: captchaToken || undefined,
      });
      turnstile.current?.reset();
      if (error) throw error.code === "captcha_failed" ? new Error("The bot check didn't go through. Please try again.") : error;
      setSent(true);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Couldn't send the email. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  if (sent) {
    return (
      <div className="glass-card rounded-2xl p-8 text-center">
        <div className="w-14 h-14 rounded-full bg-gold-500/15 border border-gold-500/30 flex items-center justify-center mx-auto mb-5">
          <MailCheck size={26} className="text-gray-600" />
        </div>
        <h2 className="font-display font-bold text-gray-900 text-xl mb-2">Check your email</h2>
        <p className="text-gray-500 text-sm leading-relaxed">
          If there&apos;s an account for <span className="font-medium text-gray-900">{email.trim()}</span>, we&apos;ve sent
          a link to choose a new password. You can open it on any device.
        </p>
        <Link href="/login" className="inline-block mt-6 text-sm text-gray-900 underline">
          Back to log in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="glass-card rounded-2xl p-8">
      <div className="mb-6">
        <label htmlFor="email" className={labelClass}>
          Email address
        </label>
        <input
          id="email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="jane@example.com"
          className={inputClass}
        />
      </div>

      {error && (
        <p className="mb-4 text-sm text-red-500 text-center" role="alert">
          {error}
        </p>
      )}

      <TurnstileWidget ref={turnstile} onToken={setCaptchaToken} className="mb-4 flex justify-center" />

      <button type="submit" disabled={loading || (captchaRequired && !captchaToken)} className={submitClass}>
        {loading ? (
          <>
            <span className={spinner} />
            Sending…
          </>
        ) : (
          <>
            Send reset link <ArrowRight size={16} />
          </>
        )}
      </button>

      <p className="text-gray-500 text-sm text-center mt-6">
        Remembered it?{" "}
        <Link href="/login" className="font-medium text-gray-900 underline">
          Log in
        </Link>
      </p>
    </form>
  );
}
