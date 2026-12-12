"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle, MailCheck } from "lucide-react";
import GoogleButton, { OrDivider } from "@/components/auth/GoogleButton";
import { GOOGLE_AUTH_ENABLED } from "@/lib/supabase/config";
import PasswordInput from "@/components/auth/PasswordInput";
import { inputClass, labelClass, spinner, submitClass } from "@/components/auth/styles";
import { FoundingPriceNote, SaleBadge, StandardPrice, useFoundingOffer } from "@/components/pricing/FoundingOffer";
import { HOST_TOOLS_PLAN, formatPrice, gstLabel, monthlyTotal, priceBreakdown } from "@/lib/billing/plans";
import { includedTools } from "@/lib/billing/includedTools";
import { TERMS_VERSION } from "@/lib/legal";
import { MIN_PASSWORD_LENGTH, signupSource } from "@/lib/signup/source";
import TurnstileWidget, { useTurnstileRequired, type TurnstileHandle } from "@/components/TurnstileWidget";

// The number of properties is chosen on /subscribe, straight after this;
// initialProperties (from the /pricing calculator) is carried over as the
// starting value there.
export default function SignupForm({
  initialProperties: properties,
  guestRepliesLive = true,
}: {
  initialProperties: number;
  // False while AI Guest Replies is "Coming soon" (lib/guest-replies/availability.ts).
  guestRepliesLive?: boolean;
}) {
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [checkEmail, setCheckEmail] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const turnstile = useRef<TurnstileHandle>(null);
  const captchaRequired = useTurnstileRequired();
  const { active: founding, prices } = useFoundingOffer();
  const agreeRef = useRef<HTMLInputElement>(null);

  // The form's own submit is stopped by the checkbox's `required`; Google
  // sign-up is a plain button, so it checks here.
  const confirmAgreed = () => {
    if (agreed) return true;
    setError("Please agree to the Terms of Service and Privacy Policy to continue.");
    agreeRef.current?.focus();
    return false;
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const result = await signupSource.signUp({ ...form, properties, captchaToken }).finally(() => turnstile.current?.reset());
      if (result.status === "signed_in") {
        // A full page load, so the middleware sees the new session cookie.
        window.location.assign(result.redirectTo);
        return;
      }
      setCheckEmail(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    }
    setLoading(false);
  };

  if (checkEmail) {
    return (
      <div className="glass-card rounded-2xl p-10 flex flex-col items-center text-center">
        <div className="w-16 h-16 rounded-full bg-gold-500/15 border border-gold-500/30 flex items-center justify-center mb-6">
          <MailCheck size={32} className="text-gray-600" />
        </div>
        <h3 className="font-display font-bold text-gray-900 text-2xl mb-3">
          Check your email, {form.name.trim().split(/\s+/)[0]}
        </h3>
        <p className="text-gray-500 text-base leading-relaxed max-w-md mb-4">
          We&apos;ve sent a confirmation link to <span className="font-medium text-gray-900">{form.email.trim()}</span>.
          Open it on any device to finish creating your account and go to your dashboard.
        </p>
        <p className="text-gray-500 text-sm leading-relaxed max-w-md mb-6">
          Next you&apos;ll choose how many properties your {HOST_TOOLS_PLAN.name} plan covers and pay securely
          with Stripe. You won&apos;t be charged until then.
        </p>
        <Link href="/login" className="text-sm text-gray-900 underline">
          Already confirmed? Log in
        </Link>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      <form onSubmit={handleSubmit} className="glass-card rounded-2xl p-8 lg:p-10 lg:col-span-3">
        <h2 className="font-display font-bold text-gray-900 text-2xl mb-6">Create your account</h2>

        {GOOGLE_AUTH_ENABLED && (
          <>
            <GoogleButton
              label="Sign up with Google"
              next={`/subscribe?properties=${properties}`}
              onError={setError}
              canStart={confirmAgreed}
              termsVersion={TERMS_VERSION}
            />
            <OrDivider />
          </>
        )}

        <div className="mb-5">
          <label htmlFor="name" className={labelClass}>
            Full name <span className="text-gray-600">*</span>
          </label>
          <input
            id="name"
            name="name"
            type="text"
            required
            autoComplete="name"
            value={form.name}
            onChange={handleChange}
            placeholder="Jane Smith"
            className={inputClass}
          />
        </div>

        <div className="mb-5">
          <label htmlFor="email" className={labelClass}>
            Email address <span className="text-gray-600">*</span>
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            value={form.email}
            onChange={handleChange}
            placeholder="jane@example.com"
            className={inputClass}
          />
        </div>

        <div className="mb-6">
          <label htmlFor="password" className={labelClass}>
            Password <span className="text-gray-600">*</span>
          </label>
          <PasswordInput
            id="password"
            name="password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            autoComplete="new-password"
            value={form.password}
            onChange={handleChange}
            aria-describedby="password-hint"
          />
          <p id="password-hint" className="text-gray-400 text-xs mt-1.5">
            At least {MIN_PASSWORD_LENGTH} characters.
          </p>
        </div>

        <div className="mb-6 flex items-start gap-1">
          {/* A 44px tap area around the small box. */}
          <label htmlFor="agree" className="-m-3 -mr-1 p-3 shrink-0 cursor-pointer">
          <input
            ref={agreeRef}
            id="agree"
            name="agree"
            type="checkbox"
            required
            checked={agreed}
            onChange={(e) => {
              setAgreed(e.target.checked);
              if (e.target.checked) setError("");
            }}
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
            . <span className="text-gray-600">*</span>
          </label>
        </div>

        {error && (
          <p className="mb-4 text-sm text-red-500 text-center" role="alert">
            {error}
          </p>
        )}

        <TurnstileWidget ref={turnstile} onToken={setCaptchaToken} className="mb-4 flex justify-center" />

        <button
          type="submit"
          disabled={loading || (captchaRequired && !captchaToken)}
          className={submitClass}
        >
          {loading ? (
            <>
              <span className={spinner} />
              Creating your account…
            </>
          ) : (
            <>
              Create account <ArrowRight size={16} />
            </>
          )}
        </button>

        <p className="text-gray-500 text-sm text-center mt-5">
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-gray-900 underline">
            Log in
          </Link>
        </p>
        <p className="text-gray-400 text-xs text-center mt-2">
          Looking for full management instead?{" "}
          <Link href="/pricing" className="underline hover:text-gray-600">
            See our Basic and Pro plans
          </Link>
          .
        </p>
      </form>

      <aside className="lg:col-span-2">
        <div className="relative rounded-2xl p-8 bg-white border-2 border-gray-900 shadow-lg shadow-gray-900/10 lg:sticky lg:top-28">
          <span className="inline-block text-gray-500 font-display font-semibold text-xs uppercase tracking-widest mb-3">
            {HOST_TOOLS_PLAN.name} plan
          </span>
          <div className="flex items-baseline gap-1.5 flex-wrap" aria-live="polite">
            {founding && <StandardPrice amount={monthlyTotal(properties)} className="text-xl" />}
            <span
              className={`font-display font-extrabold text-4xl tabular-nums ${founding ? "text-red-600" : "text-gray-900"}`}
            >
              {formatPrice(monthlyTotal(properties, prices))}
            </span>
            <span className="text-gray-500 text-sm font-medium">
              {HOST_TOOLS_PLAN.currency} /month {gstLabel()}
            </span>
            {founding && <SaleBadge properties={properties} />}
          </div>
          <FoundingPriceNote className="mt-1" />
          <p className="text-gray-500 text-sm mt-1 mb-6">
            {properties} {properties === 1 ? "property" : "properties"} · {priceBreakdown(properties, prices)}
          </p>
          <p className="text-gray-500 text-xs -mt-4 mb-6">You&apos;ll choose your number of properties before paying.</p>
          <ul className="space-y-3 pt-5 border-t border-gray-900/10">
            {includedTools(guestRepliesLive).map((t) => (
              <li key={t.name} className="flex items-start gap-3 text-sm">
                <CheckCircle size={16} className="text-gray-900 shrink-0 mt-0.5" />
                <span>
                  <span className="font-medium text-gray-900">
                    {t.name}
                    {t.comingSoon && (
                      <span className="ml-2 rounded-full bg-gray-900 px-2 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wider text-white">
                        Coming soon
                      </span>
                    )}
                  </span>
                  <span className="block text-gray-500 text-xs">{t.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
