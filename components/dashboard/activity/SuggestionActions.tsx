"use client";

import { useState } from "react";
import { AlertTriangle, Check, Loader2, UserPlus, X } from "lucide-react";
import type { ActivityItem } from "@/lib/activity/client";
import { cleaningJobAction, dismissCleaningNotice, type OpenSuggestion } from "@/lib/cleaning/supabaseRepository";
import { shortWhen } from "@/lib/cleaning/suggestion";
import { cleaningChanged } from "../cleaning/cleanEvents";
import { useActivity } from "./ActivityContext";

type Step =
  | { kind: "idle" }
  | { kind: "busy"; what: "accept" | "backup" | "ignore" }
  | { kind: "warn"; warnings: string[] }
  | { kind: "confirm_backup" }
  | { kind: "done"; message: string }
  | { kind: "error"; message: string };

const btn =
  "inline-flex items-center gap-1 min-h-9 px-3 rounded-full text-xs font-display font-semibold border disabled:opacity-60 disabled:cursor-not-allowed";
const dark = `${btn} bg-gray-900 border-gray-900 text-white hover:bg-gray-800`;
const outline = `${btn} bg-white border-gray-300 text-gray-900 hover:bg-gray-50`;

// A cleaner's suggested time, answered from the bell or the Activity page:
// Accept new time (warns first if it won't finish before the next check-in
// or clashes), Send to backup, or Ignore.
export default function SuggestionActions({ item }: { item: ActivityItem }) {
  const { suggestionFor, markRead } = useActivity();
  const [step, setStep] = useState<Step>({ kind: "idle" });
  const s: OpenSuggestion | undefined = suggestionFor(item);

  if (step.kind === "done") {
    return (
      <p className="pl-11 pr-3 pb-2 -mt-1 text-xs font-semibold text-emerald-800 inline-flex items-center gap-1" role="status">
        <Check size={13} aria-hidden /> {step.message}
      </p>
    );
  }
  if (!s) return null;

  const when = shortWhen(s.date, s.time);
  const finish = (message: string) => {
    setStep({ kind: "done", message });
    if (!item.readAt) markRead(item.id);
    cleaningChanged();
  };

  const accept = async (force: boolean) => {
    setStep({ kind: "busy", what: "accept" });
    try {
      const res = (await cleaningJobAction({ action: "accept_suggestion", jobId: s.jobKey, force })) as { emailed?: boolean };
      finish(`Booked for ${when}.${res.emailed ? ` ${s.cleanerName || "The cleaner"} has been emailed.` : ""}`);
    } catch (err) {
      const e = err as Error & { code?: string; warnings?: string[] };
      if (e.code === "warnings" && e.warnings?.length) return setStep({ kind: "warn", warnings: e.warnings });
      setStep({ kind: "error", message: e.message || "That didn't work." });
    }
  };

  const sendBackup = async () => {
    if (!s.backup) return;
    setStep({ kind: "busy", what: "backup" });
    try {
      await cleaningJobAction({ action: "send", jobId: s.jobKey, cleanerId: s.backup.id });
      finish(`Sent to ${s.backup.name} to confirm.`);
    } catch (err) {
      setStep({ kind: "error", message: err instanceof Error ? err.message : "That didn't work." });
    }
  };

  const ignore = async () => {
    setStep({ kind: "busy", what: "ignore" });
    try {
      await dismissCleaningNotice(s.noticeId);
      finish("Ignored. The clean still needs a cleaner.");
    } catch (err) {
      setStep({ kind: "error", message: err instanceof Error ? err.message : "That didn't work." });
    }
  };

  const busy = step.kind === "busy";
  const spin = (what: string) => busy && step.what === what && <Loader2 size={13} className="animate-spin" aria-hidden />;

  return (
    <div className="pl-11 pr-3 pb-2.5 -mt-1 space-y-2" data-suggestion-actions={s.jobKey}>
      {step.kind === "warn" ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-950 space-y-2">
          <p className="flex gap-1.5 font-semibold">
            <AlertTriangle size={14} className="shrink-0 mt-px" aria-hidden /> Move the clean to {when}?
          </p>
          {step.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={dark} onClick={() => accept(true)}>
              Accept anyway
            </button>
            <button type="button" className={outline} onClick={() => setStep({ kind: "idle" })}>
              Cancel
            </button>
          </div>
        </div>
      ) : step.kind === "confirm_backup" && s.backup ? (
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-2.5 text-xs text-gray-900 space-y-2">
          <p className="font-semibold">Send this clean to {s.backup.name} to confirm?</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={dark} onClick={sendBackup}>
              Send to {s.backup.name.split(" ")[0]}
            </button>
            <button type="button" className={outline} onClick={() => setStep({ kind: "idle" })}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={dark} disabled={busy} onClick={() => accept(false)}>
            {spin("accept") || <Check size={13} aria-hidden />} Accept new time
          </button>
          {s.backup && (
            <button
              type="button"
              className={outline}
              disabled={busy}
              onClick={() => setStep({ kind: "confirm_backup" })}
              title={`Send it to ${s.backup.name}, your backup cleaner`}
            >
              {spin("backup") || <UserPlus size={13} aria-hidden />} Send to backup
            </button>
          )}
          <button type="button" className={outline} disabled={busy} onClick={ignore}>
            {spin("ignore") || <X size={13} aria-hidden />} Ignore
          </button>
        </div>
      )}
      {step.kind === "error" && (
        <p className="text-xs text-red-700" role="alert">
          {step.message}
        </p>
      )}
    </div>
  );
}
