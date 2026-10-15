"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Check, HelpCircle, Loader2, Plus, X } from "lucide-react";
import { formatDateTime } from "@/lib/cleaning/dates";
import { guestRepliesRepository } from "@/lib/guest-replies/repository";
import { guestRepliesSource } from "@/lib/guest-replies/source";
import type { HouseInfo, HouseInfoTextField, UnansweredQuestion } from "@/lib/guest-replies/types";
import { inputClass, labelClass, primaryButton, sectionHeading, smallButton } from "../cleaning/ui";
import { useGuestReplies } from "./GuestRepliesContext";

type Section = {
  title: string;
  time?: "checkInTime" | "checkOutTime";
  fields: { key: HouseInfoTextField; label: string; placeholder: string; rows?: number }[];
};

// The guide, in the order a guest needs it.
const SECTIONS: Section[] = [
  {
    title: "Wifi",
    fields: [
      { key: "wifiName", label: "Network name", placeholder: "e.g. BeachBach", rows: 1 },
      { key: "wifiPassword", label: "Password", placeholder: "e.g. kiwi-sunset-24", rows: 1 },
    ],
  },
  {
    title: "Check-in",
    time: "checkInTime",
    fields: [{ key: "checkInSteps", label: "Steps", placeholder: "e.g. Lockbox by the front door, code 4821. Lights are on the left as you walk in." }],
  },
  {
    title: "Check-out",
    time: "checkOutTime",
    fields: [{ key: "checkOutSteps", label: "Steps", placeholder: "e.g. Load the dishwasher, leave towels in the bathroom, keys back in the lockbox." }],
  },
  { title: "Parking", fields: [{ key: "parking", label: "Parking", placeholder: "e.g. One car in the driveway; free street parking after 6pm." }] },
  { title: "House rules", fields: [{ key: "houseRules", label: "House rules", placeholder: "e.g. No smoking, no pets, no parties. Quiet after 10pm." }] },
  {
    title: "Appliances and heating",
    fields: [{ key: "appliances", label: "Appliances and heating", placeholder: "e.g. Heat pump remote is in the TV unit drawer. Washing machine is in the garage." }],
  },
  {
    title: "Rubbish and recycling",
    fields: [{ key: "rubbish", label: "Rubbish and recycling", placeholder: "e.g. Red bin for rubbish, yellow for recycling. Bins go out Tuesday night." }],
  },
  {
    title: "Emergency contacts",
    fields: [{ key: "emergencyContacts", label: "Emergency contacts", placeholder: "e.g. Emergencies: 111. Host: 021 123 4567. Nearest after-hours medical: …" }],
  },
  {
    title: "Local recommendations",
    fields: [{ key: "localTips", label: "Local recommendations", placeholder: "e.g. Best coffee: … Supermarket: … Favourite walk: …" }],
  },
  { title: "Other notes", fields: [{ key: "otherNotes", label: "Other notes", placeholder: "Anything else the AI should know." }] },
];

const TEXT_FIELDS = SECTIONS.flatMap((s) => s.fields.filter((f) => (f.rows ?? 3) > 1).map((f) => ({ key: f.key, section: s.title })));

const sectionFilled = (info: HouseInfo, s: Section) =>
  (s.time && info[s.time] !== "") || s.fields.some((f) => info[f.key].trim() !== "");

export default function HouseInfoPanel({ propertyId }: { propertyId: string }) {
  const { snapshot } = useGuestReplies();
  const [saved, setSaved] = useState<HouseInfo | null>(null);
  const [info, setInfo] = useState<HouseInfo | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setInfo(null);
    setError(null);
    guestRepliesRepository
      .loadHouseInfo(propertyId)
      .then((row) => {
        if (cancelled) return;
        setSaved(row);
        setInfo(row);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Couldn't load the house info.");
      });
    return () => {
      cancelled = true;
    };
  }, [propertyId]);

  if (!info || !saved) {
    return (
      <div className="glass-card rounded-2xl p-10 flex justify-center">
        {error ? (
          <p className="flex items-center gap-2 text-sm text-red-600" role="alert">
            <AlertCircle size={14} /> {error}
          </p>
        ) : (
          <Loader2 size={18} className="animate-spin text-gray-400" />
        )}
      </div>
    );
  }

  const dirty = JSON.stringify(info) !== JSON.stringify(saved);
  const filled = SECTIONS.filter((s) => sectionFilled(info, s)).length;
  const set = (patch: Partial<HouseInfo>) => {
    setInfo((prev) => (prev ? { ...prev, ...patch } : prev));
    setStatus("idle");
  };

  const save = async (next: HouseInfo) => {
    setStatus("saving");
    try {
      const row = { ...next, updatedAt: new Date().toISOString() };
      await guestRepliesRepository.saveHouseInfo(row);
      setSaved(row);
      setInfo(row);
      setStatus("saved");
      setError(null);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.");
      setStatus("idle");
      return false;
    }
  };

  // Answers a question the AI couldn't, by adding it to a section.
  const addAnswer = async (q: UnansweredQuestion, field: HouseInfoTextField, answer: string) => {
    const current = info[field].trim();
    const entry = `${q.question}\n${answer.trim()}`;
    if (await save({ ...info, [field]: current ? `${current}\n\n${entry}` : entry })) {
      await guestRepliesSource.dismissUnanswered(q.id);
    }
  };

  const questions = (snapshot?.unanswered ?? []).filter((q) => q.propertyId === propertyId);

  return (
    <div className="space-y-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save(info);
        }}
        className="glass-card rounded-2xl p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-5">
          <div>
            <h3 className={sectionHeading}>House info</h3>
            <p className="text-gray-500 text-sm mt-0.5">
              The AI answers guests from this guide only. Anything not covered here gets passed to you.
            </p>
          </div>
          <span className="shrink-0 self-start text-xs font-display font-semibold px-2.5 py-1 rounded-full bg-gray-900/8 text-gray-700">
            {filled} of {SECTIONS.length} sections filled
          </span>
        </div>

        <div className="space-y-5">
          {SECTIONS.map((s) => (
            <fieldset key={s.title} className="pt-5 first:pt-0 border-t first:border-t-0 border-pink-100">
              <legend className="sr-only">{s.title}</legend>
              <p className="font-display font-semibold text-sm text-gray-900 mb-2.5 flex items-center gap-2">
                {s.title}
                {sectionFilled(info, s) && <Check size={14} className="text-emerald-600" aria-label="filled" />}
              </p>
              <div className={`grid gap-3 ${s.time ? "sm:grid-cols-[140px_minmax(0,1fr)]" : s.fields.length > 1 ? "sm:grid-cols-2" : ""}`}>
                {s.time && (
                  <label className="text-sm">
                    <span className={labelClass}>Time</span>
                    <input
                      type="time"
                      value={info[s.time]}
                      onChange={(e) => set({ [s.time!]: e.target.value })}
                      className={inputClass}
                    />
                  </label>
                )}
                {s.fields.map((f) => (
                  <label key={f.key} className="text-sm">
                    {(s.fields.length > 1 || s.time) && <span className={labelClass}>{f.label}</span>}
                    {f.rows === 1 ? (
                      <input
                        value={info[f.key]}
                        onChange={(e) => set({ [f.key]: e.target.value })}
                        placeholder={f.placeholder}
                        aria-label={f.label}
                        className={inputClass}
                      />
                    ) : (
                      <textarea
                        value={info[f.key]}
                        onChange={(e) => set({ [f.key]: e.target.value })}
                        placeholder={f.placeholder}
                        aria-label={f.label}
                        rows={3}
                        className={`${inputClass} resize-y`}
                      />
                    )}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 mt-6 pt-5 border-t border-pink-100">
          <button type="submit" disabled={!dirty || status === "saving"} className={primaryButton}>
            {status === "saving" ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
            Save house info
          </button>
          {status === "saved" && !dirty && <span className="text-sm text-emerald-700">Saved</span>}
          {dirty && status !== "saving" && <span className="text-sm text-gray-500">Unsaved changes</span>}
          {!dirty && status !== "saved" && saved.updatedAt && (
            <span className="text-xs text-gray-400">Last saved {formatDateTime(saved.updatedAt)}</span>
          )}
          {error && (
            <span className="text-sm text-red-700 inline-flex items-center gap-1.5">
              <AlertCircle size={14} /> {error}
            </span>
          )}
        </div>
      </form>

      <div className="glass-card rounded-2xl p-6">
        <h3 className={sectionHeading}>Questions the AI couldn&apos;t answer</h3>
        <p className="text-gray-500 text-sm mt-0.5 mb-4">
          Add the answer to your house info and the AI will handle it next time.
        </p>
        {questions.length === 0 ? (
          <p className="text-sm text-gray-500 flex items-center gap-2">
            <Check size={15} className="text-emerald-600" /> All caught up for this property.
          </p>
        ) : (
          <ul className="space-y-3">
            {questions.map((q) => (
              <UnansweredRow key={q.id} question={q} onAdd={(field, answer) => addAnswer(q, field, answer)} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function UnansweredRow({
  question: q,
  onAdd,
}: {
  question: UnansweredQuestion;
  onAdd: (field: HouseInfoTextField, answer: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [field, setField] = useState<HouseInfoTextField>("otherNotes");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <li className="rounded-xl border border-pink-200 bg-white p-4">
      <div className="flex flex-col sm:flex-row sm:items-start gap-3">
        <HelpCircle size={18} className="hidden sm:block shrink-0 mt-0.5 text-gray-400" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-gray-900">{q.question}</p>
          <p className="text-xs text-gray-500 mt-0.5">
            Asked by {q.guestName} · {formatDateTime(q.askedAt)}
          </p>
        </div>
        {!open && (
          <div className="flex gap-1.5 shrink-0">
            <button onClick={() => setOpen(true)} className={`${smallButton} bg-gray-900 text-white hover:bg-gray-800`}>
              <Plus size={13} /> Add to house info
            </button>
            <button
              onClick={() => guestRepliesSource.dismissUnanswered(q.id)}
              className={`${smallButton} text-gray-500 hover:bg-gold-600 hover:text-gray-900`}
              aria-label="Dismiss question"
              title="Dismiss"
            >
              <X size={13} />
            </button>
          </div>
        )}
      </div>
      {open && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!answer.trim()) return;
            setBusy(true);
            await onAdd(field, answer);
            setBusy(false);
          }}
          className="mt-3 sm:pl-[30px] space-y-2.5"
        >
          <label className="block text-sm">
            <span className={labelClass}>Answer</span>
            <textarea
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              rows={2}
              autoFocus
              placeholder="How you'd answer this guest"
              className={`${inputClass} resize-y`}
            />
          </label>
          <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
            <label className="block text-sm sm:w-64">
              <span className={labelClass}>Add it to</span>
              <select value={field} onChange={(e) => setField(e.target.value as HouseInfoTextField)} className={inputClass}>
                {TEXT_FIELDS.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.section}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex gap-1.5">
              <button type="submit" disabled={busy || !answer.trim()} className={primaryButton}>
                {busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Add
              </button>
              <button type="button" onClick={() => setOpen(false)} className={`${smallButton} text-gray-600 hover:bg-gold-600`}>
                Cancel
              </button>
            </div>
          </div>
        </form>
      )}
    </li>
  );
}
