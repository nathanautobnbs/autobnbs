"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { inputClass, labelClass, secondaryButton } from "../cleaning/ui";

// A property's optional average nightly rate, used only for the "Estimated
// income" on the Reports page (/api/reports/rate). Blank: no estimate.
export default function NightlyRate({ propertyId }: { propertyId: string }) {
  const [state, setState] = useState<"loading" | "ready" | "saving" | "saved" | "unavailable">("loading");
  const [value, setValue] = useState("");
  const [saved, setSaved] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setState("loading");
    fetch(`/api/reports/rate?propertyId=${encodeURIComponent(propertyId)}`)
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!live) return;
        if (!res.ok) return setState("unavailable");
        const v = body?.rate == null ? "" : String(body.rate);
        setValue(v);
        setSaved(v);
        setState("ready");
      })
      .catch(() => live && setState("unavailable"));
    return () => {
      live = false;
    };
  }, [propertyId]);

  if (state === "loading") {
    return (
      <p className="flex items-center gap-2 text-sm text-gray-500">
        <Loader2 size={16} className="animate-spin" /> Loading…
      </p>
    );
  }
  if (state === "unavailable") return <p className="text-sm text-gray-500">Income estimates aren&apos;t available right now.</p>;

  const save = async () => {
    const trimmed = value.trim().replace(/[$,\s]/g, "");
    const rate = trimmed === "" ? null : Number(trimmed);
    if (rate !== null && !(Number.isFinite(rate) && rate > 0)) return setError("Enter the rate as a number of dollars, e.g. 180, or leave it blank.");
    setError(null);
    setState("saving");
    try {
      const res = await fetch("/api/reports/rate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ propertyId, rate }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || "Couldn't save the nightly rate.");
      const v = rate === null ? "" : String(rate);
      setValue(v);
      setSaved(v);
      setState("saved");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the nightly rate.");
      setState("ready");
    }
  };

  const changed = value.trim() !== saved;
  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600">
        Optional. Your average price per night, before fees. Reports multiply it by the nights booked to show an <strong>estimated</strong> income. It
        isn&apos;t shared anywhere.
      </p>
      <div>
        <label htmlFor={`rate-${propertyId}`} className={labelClass}>
          Average nightly rate (NZD)
        </label>
        <div className="flex flex-wrap gap-2">
          <div className="relative w-40">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm text-gray-500" aria-hidden>
              $
            </span>
            <input
              id={`rate-${propertyId}`}
              inputMode="decimal"
              autoComplete="off"
              className={`${inputClass} pl-8`}
              placeholder="e.g. 180"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (state === "saved") setState("ready");
              }}
            />
          </div>
          <button type="button" className={secondaryButton} disabled={!changed || state === "saving"} onClick={save}>
            {state === "saving" ? <Loader2 size={15} className="animate-spin" /> : null}
            {value.trim() === "" && saved !== "" ? "Remove" : "Save"}
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="flex items-start gap-2 text-sm text-red-700">
          <AlertCircle size={16} className="shrink-0 mt-0.5" /> {error}
        </p>
      )}
      {state === "saved" && (
        <p role="status" className="flex items-center gap-2 text-sm text-green-700">
          <CheckCircle2 size={16} className="shrink-0" /> {saved ? "Saved." : "Removed: no income estimate for this property."}
        </p>
      )}
    </div>
  );
}
