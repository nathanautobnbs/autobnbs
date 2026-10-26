"use client";

import { useEffect, useRef, useState } from "react";
import Script from "next/script";
import { Send, CheckCircle, Video, KeyRound, SlidersHorizontal, HelpCircle, type LucideIcon } from "lucide-react";
import { INTERESTS, INTEREST_OPTIONS, type Interest } from "@/lib/contact/interest";

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const INTEREST_ICONS: Record<Interest, LucideIcon> = {
  management: KeyRound,
  "host-tools": SlidersHorizontal,
  unsure: HelpCircle,
};

// Selected styles follow the path colours: light pink for Management, deep
// pink for Host Tools, and a dark outline for "not sure".
const INTEREST_SELECTED: Record<Interest, string> = {
  management: "border-gray-900 bg-gold-600 text-gray-900",
  "host-tools": "border-host bg-host text-white",
  unsure: "border-gray-900 bg-white text-gray-900",
};

const SUBMIT_LABELS: Record<Interest, string> = {
  management: "See What Your Property Can Earn",
  "host-tools": "Send My Enquiry",
  unsure: "Help Me Choose",
};

// turnstileSiteKey: TURNSTILE_SITE_KEY, passed down by the page. Without it
// (development) there's no widget and the server skips the check.
// initialInterest: from the link (/contact?interest=host-tools).
export default function ContactForm({
  turnstileSiteKey,
  initialInterest,
}: {
  turnstileSiteKey: string | null;
  initialInterest: Interest | null;
}) {
  const [interest, setInterest] = useState<Interest | null>(initialInterest);
  const option = interest ? INTEREST_OPTIONS[interest] : null;
  // Until they choose, the address is asked for (most enquiries are management).
  const addressRequired = option ? option.addressRequired : true;
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<"basic" | "pro" | "unsure" | "">("");
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    address: "",
    propertyType: "",
    message: "",
  });

  const [error, setError] = useState("");
  // Hidden honeypot: people never see it, bots fill it in.
  const [website, setWebsite] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReady, setTurnstileReady] = useState(false);
  const widgetEl = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);

  useEffect(() => {
    if (!turnstileSiteKey || !turnstileReady || !widgetEl.current || !window.turnstile || widgetId.current) return;
    widgetId.current = window.turnstile.render(widgetEl.current, {
      sitekey: turnstileSiteKey,
      callback: (token: string) => setTurnstileToken(token),
      "expired-callback": () => setTurnstileToken(""),
      "error-callback": () => setTurnstileToken(""),
    });
    return () => {
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [turnstileSiteKey, turnstileReady]);

  // Tokens work once, so a failed submit needs a fresh one.
  const resetTurnstile = () => {
    setTurnstileToken("");
    if (widgetId.current) window.turnstile?.reset(widgetId.current);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!interest) {
      setError("Please choose what you're interested in.");
      return;
    }
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          email: form.email,
          phone: form.phone,
          address: form.address,
          propertyType: form.propertyType,
          message: form.message,
          interest,
          plan: interest === "management" ? plan : "",
          website,
          turnstileToken,
        }),
      });
      const data = await res.json().catch(() => null);
      if (data?.success) {
        setSubmitted(true);
      } else {
        setError(data?.error || "Something went wrong. Please try again or email us directly.");
        resetTurnstile();
      }
    } catch {
      setError("Something went wrong. Please try again or email us directly.");
      resetTurnstile();
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  if (submitted) {
    return (
      <div className="glass-card rounded-2xl p-10 flex flex-col items-center text-center">
        <div className="w-16 h-16 rounded-full bg-gold-500/15 border border-gold-500/30 flex items-center justify-center mb-6">
          <CheckCircle size={32} className="text-gray-600" />
        </div>
        <h3 className="font-display font-bold text-gray-900 text-2xl mb-3">
          Enquiry Received!
        </h3>
        <p className="text-gray-500 text-base leading-relaxed max-w-sm mb-5">
          Thank you for reaching out! We&apos;ve received your enquiry and sent a confirmation
          to your email. Check your inbox for next steps — including a link to book your
          free 30-minute discovery call with our team.
        </p>
        <a
          href="https://calendly.com/wiari-autobnbs/30min"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 bg-gray-900 text-white font-display font-bold text-sm px-6 py-3 rounded-full shadow-md hover:bg-gray-800 hover:scale-105 transition-all duration-200"
        >
          Book Your Free 30-Min Call
        </a>
      </div>
    );
  }

  const inputClass =
    "w-full bg-navy-900/80 border border-gray-200 hover:border-gold-500/25 focus:border-gold-500/50 focus:outline-none focus:ring-2 focus:ring-gold-500/10 rounded-xl px-4 py-3.5 text-gray-900 placeholder-slate-500 text-sm transition-colors";
  const labelClass = "block text-gray-600 text-sm font-medium mb-2";

  return (
    <form onSubmit={handleSubmit} className="relative glass-card rounded-2xl p-8 lg:p-10">
      <fieldset className="mb-7">
        <legend className={labelClass}>
          What are you interested in? <span className="text-gray-600">*</span>
        </legend>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {INTERESTS.map((id) => {
            const Icon = INTEREST_ICONS[id];
            const selected = interest === id;
            const o = INTEREST_OPTIONS[id];
            return (
              <label
                key={id}
                className={`relative cursor-pointer rounded-xl border-2 px-4 py-3 sm:py-4 flex items-center gap-3 sm:block transition-all duration-200 focus-within:ring-2 focus-within:ring-host/40 ${
                  selected ? INTEREST_SELECTED[id] : "border-gray-200 bg-white text-gray-900 hover:border-pink-300"
                }`}
              >
                <input
                  type="radio"
                  name="interest"
                  value={id}
                  required
                  checked={selected}
                  onChange={() => {
                    setInterest(id);
                    setError("");
                  }}
                  className="sr-only"
                />
                <Icon size={16} className={`shrink-0 sm:mb-2 ${selected && id === "host-tools" ? "text-white" : "text-gray-700"}`} />
                <span className="block">
                  <span className="block font-display font-bold text-sm">{o.title}</span>
                  <span className={`block text-xs mt-0.5 ${selected && id === "host-tools" ? "text-white/90" : "text-gray-600"}`}>
                    {o.detail}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-5">
        <div>
          <label htmlFor="name" className={labelClass}>
            Full Name <span className="text-gray-600">*</span>
          </label>
          <input
            id="name"
            name="name"
            type="text"
            required
            value={form.name}
            onChange={handleChange}
            placeholder="Jane Smith"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="email" className={labelClass}>
            Email Address <span className="text-gray-600">*</span>
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            value={form.email}
            onChange={handleChange}
            placeholder="jane@example.com"
            className={inputClass}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-5">
        <div>
          <label htmlFor="phone" className={labelClass}>
            Phone Number
          </label>
          <input
            id="phone"
            name="phone"
            type="tel"
            value={form.phone}
            onChange={handleChange}
            placeholder="+1 (555) 000 0000"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="propertyType" className={labelClass}>
            Property Type
          </label>
          <select
            id="propertyType"
            name="propertyType"
            value={form.propertyType}
            onChange={handleChange}
            className={inputClass}
          >
            <option value="" disabled>
              Select type…
            </option>
            <option value="house">House</option>
            <option value="apartment">Apartment</option>
            <option value="unit">Unit / Townhouse</option>
            <option value="holiday-home">Holiday Home / Bach</option>
            <option value="room">Room in Home</option>
            <option value="other">Other</option>
          </select>
        </div>
      </div>

      <div className="mb-5">
        <label htmlFor="address" className={labelClass}>
          Property Address{" "}
          {addressRequired ? <span className="text-gray-600">*</span> : <span className="text-gray-400 font-normal">(optional)</span>}
        </label>
        <input
          id="address"
          name="address"
          type="text"
          required={addressRequired}
          value={form.address}
          onChange={handleChange}
          placeholder="123 Example St, Your City"
          className={inputClass}
        />
      </div>

      <div className="mb-6">
        <label htmlFor="message" className={labelClass}>
          {interest && interest !== "management" ? "Tell Us a Bit More" : "Tell Us About Your Property"}
        </label>
        <textarea
          id="message"
          name="message"
          rows={4}
          value={form.message}
          onChange={handleChange}
          placeholder={(option ?? INTEREST_OPTIONS.management).messagePlaceholder}
          className={`${inputClass} resize-none`}
        />
      </div>

      {/* Plan selection: management enquiries only */}
      {interest === "management" && (
      <div className="mb-6">
        <p className={labelClass}>Which plan are you interested in?</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Basic */}
          <button
            type="button"
            onClick={() => setPlan("basic")}
            className={`text-left rounded-xl border-2 px-4 py-4 transition-all duration-200 ${
              plan === "basic"
                ? "border-pink-400 bg-gold-600"
                : "border-gray-200 bg-white hover:border-pink-200 hover:bg-gold-600/40"
            }`}
          >
            <div className="font-display font-bold text-gray-900 text-sm mb-0.5">Basic Plan</div>
            <div className="text-pink-500 font-display font-semibold text-xs mb-1.5">15%</div>
            <div className="text-gray-500 text-xs leading-snug">Automated management, hands-off hosting</div>
          </button>

          {/* Pro */}
          <button
            type="button"
            onClick={() => setPlan("pro")}
            className={`text-left rounded-xl border-2 px-4 py-4 transition-all duration-200 ${
              plan === "pro"
                ? "border-pink-400 bg-gold-600"
                : "border-gray-200 bg-white hover:border-pink-200 hover:bg-gold-600/40"
            }`}
          >
            <div className="flex items-center gap-1.5 mb-0.5">
              <span className="font-display font-bold text-gray-900 text-sm">Pro Plan</span>
              <span className="text-[10px] font-display font-bold bg-gray-900 text-white px-1.5 py-0.5 rounded-full uppercase tracking-wide">Popular</span>
            </div>
            <div className="text-pink-500 font-display font-semibold text-xs mb-1.5">20%</div>
            <div className="text-gray-500 text-xs leading-snug">Full service, completely done for you</div>
          </button>

          {/* Not Sure Yet */}
          <button
            type="button"
            onClick={() => setPlan("unsure")}
            className={`text-left rounded-xl border-2 px-4 py-4 transition-all duration-200 ${
              plan === "unsure"
                ? "border-pink-400 bg-gold-600"
                : "border-gray-200 bg-white hover:border-pink-200 hover:bg-gold-600/40"
            }`}
          >
            <div className="flex items-center gap-1.5 mb-0.5">
              <Video size={13} className="text-gray-400 shrink-0" />
              <span className="font-display font-bold text-gray-900 text-sm">Not Sure Yet</span>
            </div>
            <div className="text-pink-500 font-display font-semibold text-xs mb-1.5">Let&apos;s Talk</div>
            <div className="text-gray-500 text-xs leading-snug">No stress, we&apos;ll figure it out together on a quick Zoom call</div>
          </button>
        </div>

        {plan === "unsure" && (
          <p className="mt-3 text-gray-500 text-xs leading-relaxed bg-gold-600/60 border border-pink-200 rounded-lg px-4 py-3">
            We&apos;ll reach out to schedule a free 15 minute Zoom call at a time that suits you.
          </p>
        )}
      </div>
      )}

      {/* Honeypot: off-screen, skipped by keyboard and screen readers. */}
      <div aria-hidden="true" className="absolute -left-[9999px] w-px h-px overflow-hidden">
        <label htmlFor="website">Website</label>
        <input
          id="website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
      </div>

      {turnstileSiteKey && (
        <>
          <Script
            src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
            strategy="afterInteractive"
            onReady={() => setTurnstileReady(true)}
          />
          <div ref={widgetEl} className="mb-5 flex justify-center min-h-[65px]" />
        </>
      )}

      {error && (
        <p className="mb-4 text-sm text-red-500 text-center">{error}</p>
      )}

      <button
        type="submit"
        disabled={loading || (!!turnstileSiteKey && !turnstileToken)}
        className={`w-full inline-flex items-center justify-center gap-2.5 font-display font-bold text-base px-8 py-4 rounded-full shadow-xl hover:scale-[1.01] transition-all duration-200 disabled:opacity-70 disabled:cursor-not-allowed disabled:hover:scale-100 ${
          interest === "host-tools"
            ? "bg-host text-white shadow-host/25 hover:bg-host-deep"
            : "bg-gray-900 text-white shadow-gray-900/20 hover:bg-gray-800"
        }`}
      >
        {loading ? (
          <>
            <span className="w-4 h-4 border-2 border-navy-900/30 border-t-navy-900 rounded-full animate-spin" />
            Sending…
          </>
        ) : (
          <>
            <Send size={16} />
            {interest ? SUBMIT_LABELS[interest] : SUBMIT_LABELS.management}
          </>
        )}
      </button>

      <p className="text-gray-400 text-xs text-center mt-4">
        No obligation. No spam. We typically respond within one business day.
      </p>
    </form>
  );
}
