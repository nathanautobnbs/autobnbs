"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Check, HelpCircle, Lightbulb, Loader2, Plus, X } from "lucide-react";
import { formatDateTime } from "@/lib/cleaning/dates";
import { guestRepliesRepository } from "@/lib/guest-replies/repository";
import { guestRepliesSource } from "@/lib/guest-replies/source";
import { HOUSE_INFO_SECTIONS as SECTIONS, houseInfoCompleteness, sectionFilled } from "@/lib/guest-replies/houseInfoSections";
import type { HouseInfo, HouseInfoTextField, UnansweredQuestion } from "@/lib/guest-replies/types";
import { inputClass, labelClass, primaryButton, sectionHeading, smallButton } from "../cleaning/ui";
import { useGuestReplies } from "./GuestRepliesContext";

const TEXT_FIELDS = SECTIONS.flatMap((s) => s.fields.filter((f) => (f.rows ?? 3) > 1).map((f) => ({ key: f.key, section: s.title })));

// The tip card shows on a property's first visit to House info, until
// dismissed. Per browser: it's only a reminder.
const TIP_SEEN_KEY = "autobnbs:guest-replies:house-info-tip-seen";

function useFirstVisitTip(propertyId: string): [boolean, () => void] {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      const seen: string[] = JSON.parse(window.localStorage.getItem(TIP_SEEN_KEY) ?? "[]");
      if (!Array.isArray(seen) || !seen.includes(propertyId)) {
        setShow(true);
        window.localStorage.setItem(TIP_SEEN_KEY, JSON.stringify([...(Array.isArray(seen) ? seen : []), propertyId]));
      }
    } catch {
      // No storage: skip the tip rather than show it every time.
    }
  }, [propertyId]);
  return [show, () => setShow(false)];
}

export default function HouseInfoPanel({ propertyId }: { propertyId: string }) {
  const { snapshot } = useGuestReplies();
  const [saved, setSaved] = useState<HouseInfo | null>(null);
  const [info, setInfo] = useState<HouseInfo | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const [showTip, dismissTip] = useFirstVisitTip(propertyId);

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
  const { filled, total } = houseInfoCompleteness(info);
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
      {showTip && (
        <div role="note" className="glass-card rounded-2xl p-5 flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-gold-600 flex items-center justify-center shrink-0">
            <Lightbulb size={19} className="text-gray-900" />
          </div>
          <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-start gap-3">
            <div className="flex-1 min-w-0">
              <p className="font-display font-semibold text-sm text-gray-900">How the AI uses this</p>
              <p className="text-sm text-gray-600 mt-0.5">
                The AI only drafts replies to guests from the house info below. If a guest asks something that isn&apos;t covered, it
                doesn&apos;t guess: it flags the conversation under <strong>Needs you</strong> in your inbox so you can reply.
              </p>
            </div>
            <button type="button" onClick={dismissTip} className={`${smallButton} self-start shrink-0 bg-gray-900/8 text-gray-700 hover:bg-gold-600`}>
              Got it
            </button>
          </div>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save(info);
        }}
        className="glass-card rounded-2xl p-6"
      >
        <div className="mb-5">
          <h3 className={sectionHeading}>House info</h3>
          <p className="text-gray-500 text-sm mt-0.5">
            The AI drafts replies to guests from this guide only. Anything not covered here gets passed to you.
          </p>
        </div>

        <div className="rounded-xl bg-gray-900/[0.04] border border-pink-100 p-4 mb-6">
          <div className="flex items-baseline justify-between gap-3 mb-2">
            <p id="house-info-completeness" className="font-display font-semibold text-sm text-gray-900">
              House info completeness
            </p>
            <p className="text-sm text-gray-700 shrink-0">
              <strong>{filled}</strong> of {total} sections filled
            </p>
          </div>
          <div
            role="progressbar"
            aria-labelledby="house-info-completeness"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={filled}
            aria-valuetext={`${filled} of ${total} sections filled`}
            className="h-2.5 rounded-full bg-gray-900/10 overflow-hidden"
          >
            <div
              className={`h-full rounded-full transition-[width] duration-300 ${filled === total ? "bg-emerald-600" : "bg-gray-900"}`}
              style={{ width: `${(filled / total) * 100}%` }}
            />
          </div>
          <p className="text-xs text-gray-600 mt-2">
            {filled === total
              ? "Every section is filled in. Keep it up to date as things change."
              : "The more you fill in, the more questions the AI can answer for you."}
          </p>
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
