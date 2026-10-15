"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle, Eye, EyeOff, Info } from "lucide-react";
import PropertyStepper from "@/components/pricing/PropertyStepper";
import { HOST_TOOLS_PLAN, INCLUDED_TOOLS, formatPrice, gstLabel, monthlyTotal, priceBreakdown } from "@/lib/billing/plans";
import { MIN_PASSWORD_LENGTH, signupSource } from "@/lib/signup/source";

const inputClass =
  "w-full bg-navy-900/80 border border-gray-200 hover:border-gold-500/25 focus:border-gold-500/50 focus:outline-none focus:ring-2 focus:ring-gold-500/10 rounded-xl px-4 py-3.5 text-gray-900 placeholder-slate-500 text-sm transition-colors";
const labelClass = "block text-gray-600 text-sm font-medium mb-2";

export default function SignupForm({ initialProperties }: { initialProperties: number }) {
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [properties, setProperties] = useState(initialProperties);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [redirectTo, setRedirectTo] = useState<string | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const result = await signupSource.signUp({ ...form, properties });
      if (signupSource.live) window.location.href = result.redirectTo;
      else setRedirectTo(result.redirectTo);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  if (redirectTo) {
    return (
      <div className="glass-card rounded-2xl p-10 flex flex-col items-center text-center">
        <div className="w-16 h-16 rounded-full bg-gold-500/15 border border-gold-500/30 flex items-center justify-center mb-6">
          <CheckCircle size={32} className="text-gray-600" />
        </div>
        <h3 className="font-display font-bold text-gray-900 text-2xl mb-3">You&apos;re all set, {form.name.trim().split(/\s+/)[0]}!</h3>
        <p className="text-gray-500 text-base leading-relaxed max-w-md mb-4">
          Your {HOST_TOOLS_PLAN.name} plan is for {properties} {properties === 1 ? "property" : "properties"} at{" "}
          {formatPrice(monthlyTotal(properties))} a month {gstLabel()}.
        </p>
        <p className="text-gray-500 text-xs leading-relaxed max-w-md mb-6 bg-gold-600/60 border border-pink-200 rounded-lg px-4 py-3 flex items-start gap-2 text-left">
          <Info size={14} className="shrink-0 mt-0.5" />
          Sign-up is a preview for now: no account was created and you haven&apos;t been charged.
        </p>
        <Link
          href={redirectTo}
          className="inline-flex items-center gap-2 bg-gray-900 text-white font-display font-bold text-sm px-6 py-3 rounded-full shadow-md hover:bg-gray-800 hover:scale-105 transition-all duration-200"
        >
          Go to your dashboard <ArrowRight size={16} />
        </Link>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      <form onSubmit={handleSubmit} className="glass-card rounded-2xl p-8 lg:p-10 lg:col-span-3">
        <h2 className="font-display font-bold text-gray-900 text-2xl mb-6">Create your account</h2>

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
          <div className="relative">
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              required
              minLength={MIN_PASSWORD_LENGTH}
              autoComplete="new-password"
              value={form.password}
              onChange={handleChange}
              className={`${inputClass} pr-12`}
              aria-describedby="password-hint"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-gray-500 hover:text-gray-900"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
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
          className="w-full inline-flex items-center justify-center gap-2.5 bg-gold-gradient text-gray-900 font-display font-bold text-base px-8 py-4 rounded-full shadow-xl shadow-gold-500/25 hover:shadow-gold-500/40 hover:scale-[1.01] transition-all duration-200 disabled:opacity-70 disabled:cursor-not-allowed disabled:hover:scale-100"
        >
          {loading ? (
            <>
              <span className="w-4 h-4 border-2 border-navy-900/30 border-t-navy-900 rounded-full animate-spin" />
              Creating your account…
            </>
          ) : (
            <>
              Create account <ArrowRight size={16} />
            </>
          )}
        </button>

        <p className="text-gray-400 text-xs text-center mt-4">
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
