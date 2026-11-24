"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Loader2, Mail } from "lucide-react";

export default function ConfirmSubscription({ token }: { token: string }) {
  const [state, setState] = useState<"ready" | "sending" | "done" | "error">(token ? "ready" : "error");
  const [error, setError] = useState(token ? "" : "This link doesn't work. Please sign up again at the bottom of any page.");

  const confirm = async () => {
    setState("sending");
    try {
      const res = await fetch("/api/newsletter/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || "Sorry, we couldn't confirm your subscription just now.");
      setState("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sorry, we couldn't confirm your subscription just now.");
      setState("error");
    }
  };

  if (state === "done") {
    return (
      <div role="status" className="space-y-3 text-center">
        <CheckCircle2 size={40} className="mx-auto text-green-600" aria-hidden />
        <h1 className="font-display text-2xl font-bold text-gray-900">You&apos;re subscribed</h1>
        <p className="text-gray-600">Thanks! The next AutoBNBs newsletter will land in your inbox. Every issue has an unsubscribe link.</p>
        <Link href="/" className="inline-block pt-2 font-semibold text-pink-700 underline underline-offset-2">
          Back to AutoBNBs
        </Link>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="space-y-4 text-center">
        <h1 className="font-display text-2xl font-bold text-gray-900">Confirm your subscription</h1>
        <Problem message={error} />
      </div>
    );
  }

  return (
    <div className="space-y-4 text-center">
      <Mail size={36} className="mx-auto text-pink-600" aria-hidden />
      <h1 className="font-display text-2xl font-bold text-gray-900">Confirm your subscription</h1>
      <p className="text-gray-600">Hosting tips and AutoBNBs news, about once a month. You can unsubscribe at any time.</p>
      {state === "error" && <Problem message={error} />}
      <button
        type="button"
        onClick={confirm}
        disabled={state === "sending"}
        className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gray-900 px-6 py-3 font-semibold text-white hover:bg-gray-800 disabled:opacity-60"
      >
        {state === "sending" && <Loader2 size={18} className="animate-spin" aria-hidden />}
        Yes, subscribe me
      </button>
    </div>
  );
}

function Problem({ message }: { message: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-left text-sm text-red-800">
      <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden /> {message}
    </p>
  );
}
