"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Loader2, MailX } from "lucide-react";

export default function UnsubscribeButton({ token }: { token: string }) {
  const [state, setState] = useState<"ready" | "sending" | "done" | "error">("ready");
  const [error, setError] = useState("");

  const unsubscribe = async () => {
    setState("sending");
    try {
      const res = await fetch("/api/email/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || "Sorry, that didn't work. Please try again.");
      setState("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sorry, that didn't work. Please try again.");
      setState("error");
    }
  };

  if (state === "done") {
    return (
      <div role="status" className="space-y-3 text-center">
        <CheckCircle2 size={40} className="mx-auto text-green-600" aria-hidden />
        <h1 className="font-display text-2xl font-bold text-gray-900">You&apos;re unsubscribed</h1>
        <p className="text-gray-600">
          We won&apos;t email you about new newsletter issues. You can still read them in your dashboard, and turn the emails
          back on in{" "}
          <Link href="/dashboard/account#email-settings" className="font-semibold text-pink-700 underline underline-offset-2">
            Email settings
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-center">
      <MailX size={36} className="mx-auto text-pink-600" aria-hidden />
      <h1 className="font-display text-2xl font-bold text-gray-900">Unsubscribe from newsletter emails?</h1>
      <p className="text-gray-600">
        You&apos;ll stop getting an email when a new AutoBNBs newsletter issue comes out. Emails about your account and
        cleans aren&apos;t affected.
      </p>
      {(state === "error" || !token) && (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-left text-sm text-red-800">
          <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden />
          {token ? error : "This unsubscribe link doesn't work. You can turn emails off in Account settings > Email settings."}
        </p>
      )}
      <button
        type="button"
        onClick={unsubscribe}
        disabled={!token || state === "sending"}
        className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gray-900 px-6 py-3 font-semibold text-white hover:bg-gray-800 disabled:opacity-50"
      >
        {state === "sending" && <Loader2 size={18} className="animate-spin" aria-hidden />}
        Unsubscribe
      </button>
    </div>
  );
}
