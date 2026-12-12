"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { browserSupabase } from "@/lib/supabase/browser";
import { authCallbackUrl } from "@/lib/supabase/redirects";
import GoogleButton, { OrDivider } from "./GoogleButton";
import { GOOGLE_AUTH_ENABLED } from "@/lib/supabase/config";
import PasswordInput from "./PasswordInput";
import MfaCodeForm from "./MfaCodeForm";
import TurnstileWidget, { useTurnstileRequired, type TurnstileHandle } from "../TurnstileWidget";
import { needsCode } from "@/lib/supabase/mfa";
import { inputClass, labelClass, spinner, submitClass } from "./styles";

export default function LoginForm({
  next,
  initialError,
  initialNotice = "",
}: {
  next: string;
  initialError: string;
  initialNotice?: string;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(initialError);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [notice, setNotice] = useState(initialNotice);
  // Cloudflare Turnstile: Supabase checks it (CAPTCHA protection) once that's on.
  const [captchaToken, setCaptchaToken] = useState("");
  const turnstile = useRef<TurnstileHandle>(null);
  const captchaRequired = useTurnstileRequired();
  // Two-step verification is on: the password was right, now the code.
  const [codeStep, setCodeStep] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setNotice("");
    setUnconfirmed(false);
    try {
      const { error } = await browserSupabase().auth.signInWithPassword({
        email: email.trim(),
        password,
        options: captchaToken ? { captchaToken } : undefined,
      });
      turnstile.current?.reset();
      if (error) {
        if (error.code === "captcha_failed") throw new Error("The bot check didn't go through. Please try again.");
        if (error.code === "email_not_confirmed") {
          setUnconfirmed(true);
          throw new Error("Please confirm your email first. Check your inbox for the link we sent.");
        }
        if (error.code === "invalid_credentials") throw new Error("That email and password don't match.");
        throw error;
      }
      if (await needsCode()) {
        setCodeStep(true);
        setLoading(false);
        return;
      }
      // A full page load, so the middleware sees the new session cookie.
      window.location.assign(next);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Couldn't log you in. Please try again.");
      setLoading(false);
    }
  };

  const resendConfirmation = async () => {
    setError("");
    const { error } = await browserSupabase().auth.resend({
      type: "signup",
      email: email.trim(),
      options: { emailRedirectTo: authCallbackUrl(next) },
    });
    if (error) setError(error.message);
    else setNotice("Sent. Check your inbox for a new confirmation link.");
  };

  if (codeStep) {
    return (
      <div className="glass-card rounded-2xl p-8">
        <MfaCodeForm next={next} />
      </div>
    );
  }

  return (
    <div className="glass-card rounded-2xl p-8">
      {GOOGLE_AUTH_ENABLED && (
        <>
          <GoogleButton next={next} onError={setError} />
          <OrDivider />
        </>
      )}

      <form onSubmit={handleSubmit}>
        <div className="mb-5">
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

        <div className="mb-6">
          <div className="flex items-baseline justify-between">
            <label htmlFor="password" className={labelClass}>
              Password
            </label>
            <Link href="/forgot-password" className="inline-block py-3.5 -my-3.5 text-xs text-gray-500 underline hover:text-gray-900">
              Forgot password?
            </Link>
          </div>
          <PasswordInput
            id="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        {error && (
          <p className="mb-4 text-sm text-red-500 text-center" role="alert">
            {error}
            {unconfirmed && email.trim() && (
              <>
                {" "}
                <button type="button" onClick={resendConfirmation} className="underline hover:text-red-700">
                  Resend the link
                </button>
              </>
            )}
          </p>
        )}
        {notice && (
          <p className="mb-4 text-sm text-gray-600 text-center" role="status">
            {notice}
          </p>
        )}

        <TurnstileWidget ref={turnstile} onToken={setCaptchaToken} className="mb-4 flex justify-center" />

        <button type="submit" disabled={loading || (captchaRequired && !captchaToken)} className={submitClass}>
          {loading ? (
            <>
              <span className={spinner} />
              Logging in…
            </>
          ) : (
            <>
              Log in <ArrowRight size={16} />
            </>
          )}
        </button>
      </form>

      <p className="text-gray-500 text-sm text-center mt-6">
        New to Host Tools?{" "}
        <Link href="/signup" className="font-medium text-gray-900 underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}
