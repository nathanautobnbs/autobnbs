"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle, MailCheck } from "lucide-react";
import GoogleButton, { OrDivider } from "@/components/auth/GoogleButton";
import PasswordInput from "@/components/auth/PasswordInput";
import { inputClass, labelClass, spinner, submitClass } from "@/components/auth/styles";
import PropertyStepper from "@/components/pricing/PropertyStepper";
import { HOST_TOOLS_PLAN, INCLUDED_TOOLS, formatPrice, gstLabel, monthlyTotal, priceBreakdown } from "@/lib/billing/plans";
import { MIN_PASSWORD_LENGTH, signupSource } from "@/lib/signup/source";

export default function SignupForm({ initialProperties }: { initialProperties: number }) {
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [properties, setProperties] = useState(initialProperties);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [checkEmail, setCheckEmail] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const result = await signupSource.signUp({ ...form, properties });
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
          Open it in this browser to finish creating your account and go to your dashboard.
        </p>
        <p className="text-gray-500 text-sm leading-relaxed max-w-md mb-6">
          Your {HOST_TOOLS_PLAN.name} plan will cover {properties} {properties === 1 ? "property" : "properties"} at{" "}
          {formatPrice(monthlyTotal(properties))} a month {gstLabel()}. You won&apos;t be charged yet.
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

        <GoogleButton label="Sign up with Google" onError={setError} />
        <OrDivider />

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

        <div className="mb-6">
          <label htmlFor="properties" className={labelClass}>
            How many properties?
          </label>
          <PropertyStepper id="properties" value={properties} onChange={setProperties} />
          <p className="text-gray-400 text-xs mt-2">You can change this anytime from your dashboard.</p>
        </div>

        {error && (
          <p className="mb-4 text-sm text-red-500 text-center" role="alert">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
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
            <span className="font-display font-extrabold text-4xl text-gray-900 tabular-nums">
              {formatPrice(monthlyTotal(properties))}
            </span>
            <span className="text-gray-500 text-sm font-medium">
              {HOST_TOOLS_PLAN.currency} /month {gstLabel()}
            </span>
          </div>
          <p className="text-gray-500 text-sm mt-1 mb-6">
            {properties} {properties === 1 ? "property" : "properties"} · {priceBreakdown(properties)}
          </p>
          <ul className="space-y-3 pt-5 border-t border-gray-900/10">
            {INCLUDED_TOOLS.map((t) => (
              <li key={t.name} className="flex items-start gap-3 text-sm">
                <CheckCircle size={16} className="text-gray-900 shrink-0 mt-0.5" />
                <span>
                  <span className="font-medium text-gray-900">{t.name}</span>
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
