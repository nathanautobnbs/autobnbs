"use client";

import { useState } from "react";
import { AlertCircle, Mail, Pencil, Phone, UserRound, X } from "lucide-react";
import type { HostDetails } from "@/lib/cleaning/types";
import { iconButton, inputClass, labelClass, primaryButton, sectionHeading } from "./ui";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isHostComplete(host: HostDetails | null): host is HostDetails {
  return !!host && !!host.name.trim() && EMAIL_RE.test(host.email.trim()) && !!host.phone.trim();
}

// The host's own contact details. Cleaners see them in every job email,
// and replies go to this email. Nothing can be sent until they're filled in.
export default function HostDetailsCard({
  host,
  onSave,
}: {
  host: HostDetails | null;
  onSave: (host: HostDetails) => Promise<void>;
}) {
  const complete = isHostComplete(host);
  const [draft, setDraft] = useState<HostDetails | null>(complete ? null : host ?? { name: "", email: "", phone: "" });
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const next = { name: draft.name.trim(), email: draft.email.trim(), phone: draft.phone.trim() };
    if (!next.name) return setError("Add your name.");
    if (!EMAIL_RE.test(next.email)) return setError("Add a valid email. Cleaners' replies come here.");
    if (!next.phone) return setError("Add a phone number cleaners can call.");
    try {
      await onSave(next);
      setDraft(null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save your details.");
    }
  };

  return (
    <div className="glass-card rounded-2xl p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className={sectionHeading}>Your details</h3>
          <p className="text-xs text-gray-500 mt-0.5">
            Shown to cleaners in job emails. Their replies come to your email.
          </p>
        </div>
        {!draft && complete && (
          <button onClick={() => setDraft({ ...host })} className={iconButton} aria-label="Edit your details">
            <Pencil size={15} />
          </button>
        )}
      </div>

      {draft ? (
        <form onSubmit={submit} className="mt-4">
          {!complete && (
            <p className="mb-3 flex items-start gap-2 text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              Add your details before sending jobs to cleaners.
            </p>
          )}
          <div className="grid sm:grid-cols-3 gap-3">
            <label className="block">
              <span className={labelClass}>Your name</span>
              <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} autoComplete="name" placeholder="e.g. Nathan Smith" maxLength={100} className={inputClass} />
            </label>
            <label className="block">
              <span className={labelClass}>Email</span>
              <input type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} autoComplete="email" placeholder="you@example.com" maxLength={254} className={inputClass} />
            </label>
            <label className="block">
              <span className={labelClass}>Phone</span>
              <input type="tel" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} autoComplete="tel" placeholder="021 123 4567" maxLength={40} className={inputClass} />
            </label>
          </div>
          {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
          <div className="mt-3 flex gap-2">
            <button type="submit" className={primaryButton}>
              Save details
            </button>
            {complete && (
              <button type="button" onClick={() => setDraft(null)} className={iconButton} aria-label="Cancel">
                <X size={18} />
              </button>
            )}
          </div>
        </form>
      ) : (
        complete && (
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 text-sm text-gray-700">
            <span className="flex items-center gap-1.5">
              <UserRound size={14} className="text-gray-500" /> {host.name}
            </span>
            <span className="flex items-center gap-1.5">
              <Mail size={14} className="text-gray-500" /> {host.email}
            </span>
            <span className="flex items-center gap-1.5">
              <Phone size={14} className="text-gray-500" /> {host.phone}
            </span>
          </div>
        )
      )}
    </div>
  );
}
