"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, MapPin, CalendarDays, CalendarClock, House } from "lucide-react";
import { addDays } from "@/lib/cleaning/dates";
import { SUGGEST_WITHIN_DAYS, shortWhen } from "@/lib/cleaning/suggestion";

export default function RespondForm({
  token,
  action,
  propertyName,
  address,
  when,
  hostName,
  cleanDate,
  cleanTime,
}: {
  token: string;
  action: "confirm" | "decline";
  propertyName: string;
  address: string;
  when: string;
  hostName: string;
  cleanDate: string;
  cleanTime: string | null;
}) {
  const [message, setMessage] = useState("");
  // A decline can suggest another day and start time.
  const [suggesting, setSuggesting] = useState(false);
  const [suggestDate, setSuggestDate] = useState(cleanDate);
  const [suggestTime, setSuggestTime] = useState(cleanTime ?? "10:00");
  const [suggested, setSuggested] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const confirm = action === "confirm";
  const hostFirst = hostName.trim().split(/\s+/)[0] || "your host";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("sending");
    setError(null);
    try {
      const res = await fetch("/api/cleaning/respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, message, ...(suggesting && !confirm ? { suggestDate, suggestTime } : {}) }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || "Something went wrong. Please try again.");
      setSuggested(suggesting && !confirm ? shortWhen(suggestDate, suggestTime) : null);
      setState("sent");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setState("error");
    }
  };

  if (state === "sent") {
    return (
      <div className="glass-card rounded-2xl p-8 text-center">
        <CheckCircle2 size={36} className="mx-auto mb-3 text-emerald-600" />
        <h1 className="font-display font-bold text-2xl text-gray-900 mb-2">Thanks, {hostFirst} has been told</h1>
        <p className="text-gray-600 text-sm">
          {confirm
            ? `We've let ${hostFirst} know you'll be there.`
            : suggested
              ? `We've let ${hostFirst} know you can't make it, and suggested ${suggested} instead. If they accept, you'll get an email saying you're booked.`
              : `We've let ${hostFirst} know you can't make it.`}{" "}
          You can close this page.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="glass-card rounded-2xl p-6 sm:p-8">
      <h1 className="font-display font-bold text-2xl text-gray-900">
        {confirm ? "Confirm this clean" : "Can't make this clean?"}
      </h1>
      <p className="text-gray-600 text-sm mt-1">
        {confirm
          ? `Press the button to let ${hostFirst} know you'll be there.`
          : `Let ${hostFirst} know so they can arrange someone else.`}
      </p>

      <dl className="mt-5 rounded-xl bg-navy-800 border border-pink-200 p-4 space-y-2.5 text-sm">
        <div className="flex gap-2.5">
          <dt className="sr-only">Property</dt>
          <House size={16} className="shrink-0 mt-0.5 text-gray-500" aria-hidden />
          <dd className="font-semibold text-gray-900">{propertyName}</dd>
        </div>
        {address && (
          <div className="flex gap-2.5">
            <dt className="sr-only">Address</dt>
            <MapPin size={16} className="shrink-0 mt-0.5 text-gray-500" aria-hidden />
            <dd className="text-gray-700">{address}</dd>
          </div>
        )}
        <div className="flex gap-2.5">
          <dt className="sr-only">When</dt>
          <CalendarDays size={16} className="shrink-0 mt-0.5 text-gray-500" aria-hidden />
          <dd className="text-gray-700">{when}</dd>
        </div>
      </dl>

      <label className="block mt-5">
        <span className="block text-gray-600 font-medium text-sm mb-1.5">
          {confirm ? "Anything your host should know?" : "Reason"}{" "}
          <span className="font-normal text-gray-400">(optional)</span>
        </span>
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={3}
          maxLength={500}
          placeholder={
            confirm
              ? "e.g. I'll arrive around 11 and need fresh dishwasher tablets"
              : "e.g. I'm unwell, but could do Sunday instead"
          }
          className="w-full rounded-xl border border-pink-200 px-4 py-2.5 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-gray-900/20 resize-y"
        />
      </label>

      {!confirm && (
        <div className="mt-5 rounded-xl border border-pink-200 bg-white p-4">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={suggesting}
              onChange={(e) => setSuggesting(e.target.checked)}
              className="mt-0.5 w-5 h-5 shrink-0 accent-gray-900"
            />
            <span className="text-sm">
              <span className="flex items-center gap-1.5 font-semibold text-gray-900">
                <CalendarClock size={15} aria-hidden /> Suggest another time
              </span>
              <span className="block text-gray-600 mt-0.5">
                Could you do it another day or time? {hostFirst} can accept it with one tap.
              </span>
            </span>
          </label>
          {suggesting && (
            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-gray-600 font-medium text-sm mb-1.5">Day</span>
                <input
                  type="date"
                  required
                  value={suggestDate}
                  min={cleanDate}
                  max={addDays(cleanDate, SUGGEST_WITHIN_DAYS)}
                  onChange={(e) => setSuggestDate(e.target.value)}
                  className="w-full rounded-xl border border-pink-200 px-3 py-2.5 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-gray-900/20"
                />
              </label>
              <label className="block">
                <span className="block text-gray-600 font-medium text-sm mb-1.5">Start time</span>
                <input
                  type="time"
                  required
                  value={suggestTime}
                  onChange={(e) => setSuggestTime(e.target.value)}
                  className="w-full rounded-xl border border-pink-200 px-3 py-2.5 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-gray-900/20"
                />
              </label>
            </div>
          )}
        </div>
      )}

      {error && (
        <p className="mt-4 flex items-start gap-2 text-sm text-red-700">
          <AlertCircle size={16} className="shrink-0 mt-0.5" /> {error}
        </p>
      )}

      <button
        type="submit"
        disabled={state === "sending"}
        className={`mt-6 w-full inline-flex items-center justify-center gap-2 font-display font-semibold text-base px-5 py-3.5 rounded-full shadow-md transition-colors disabled:opacity-50 ${
          confirm ? "bg-gray-900 text-white hover:bg-gray-800" : "bg-red-600 text-white hover:bg-red-700"
        }`}
      >
        {state === "sending" && <Loader2 size={18} className="animate-spin" />}
        {confirm ? "Confirm I'll be there" : suggesting ? `Send ${hostFirst} my suggested time` : `Tell ${hostFirst} I can't make it`}
      </button>
    </form>
  );
}
