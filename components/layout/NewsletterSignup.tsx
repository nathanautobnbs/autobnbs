"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";
import TurnstileWidget, { turnstileSiteKeyFromPage, type TurnstileHandle } from "@/components/TurnstileWidget";

// The newsletter sign-up in the footer (/api/newsletter/subscribe, then a
// confirmation email: lib/newsletter.ts). The bot check only loads once
// someone starts typing an address.
export default function NewsletterSignup() {
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [token, setToken] = useState("");
  const [started, setStarted] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const turnstile = useRef<TurnstileHandle>(null);

  const needsCheck = started && !!turnstileSiteKeyFromPage();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (state === "sending") return;
    if (needsCheck && !token) return setError("Please complete the quick check below first.");
    setError("");
    setState("sending");
    try {
      const res = await fetch("/api/newsletter/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, website, turnstileToken: token }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || "Sorry, something went wrong. Please try again.");
      setState("sent");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sorry, something went wrong. Please try again.");
      setState("idle");
      turnstile.current?.reset();
    }
  };

  if (state === "sent") {
    return (
      <p role="status" className="flex items-start gap-2 text-sm text-stone-200">
        <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-green-400" aria-hidden />
        <span>
          Nearly there: check your inbox for <span className="break-all">{email}</span> and click the link to confirm.
        </span>
      </p>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="relative w-full">
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="newsletter-email" className="sr-only">
          Email address
        </label>
        <input
          id="newsletter-email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          placeholder="you@example.com"
          value={email}
          onFocus={() => setStarted(true)}
          onChange={(e) => {
            setEmail(e.target.value);
            setStarted(true);
          }}
          className="min-h-11 w-full min-w-0 rounded-full border border-white/15 bg-white/10 px-4 text-sm text-white placeholder:text-stone-400 focus:border-pink-300 focus:outline-none focus:ring-2 focus:ring-pink-300/40 sm:max-w-xs"
        />
        {/* Hidden from people; bots fill it in. */}
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          className="absolute -left-[9999px] h-px w-px opacity-0"
        />
        <button
          type="submit"
          disabled={state === "sending" || !email.trim()}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-gray-900 hover:bg-pink-50 disabled:opacity-60"
        >
          {state === "sending" && <Loader2 size={16} className="animate-spin" aria-hidden />}
          Subscribe
        </button>
      </div>
      {needsCheck && <TurnstileWidget ref={turnstile} onToken={setToken} className="mt-3" />}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-300">
          {error}
        </p>
      )}
      <p className="mt-2 text-xs text-stone-400">
        We&apos;ll email you to confirm first. Unsubscribe any time.{" "}
        <Link href="/privacy#newsletter" className="underline underline-offset-2 hover:text-white">
          Privacy
        </Link>
      </p>
    </form>
  );
}
