"use client";

import { useState } from "react";
import { Mail, Pencil, Phone, Plus, Trash2, Users, X } from "lucide-react";
import type { Cleaner } from "@/lib/cleaning/types";
import { iconButton, inputClass, labelClass, primaryButton, secondaryButton, sectionHeading, smallButton } from "./ui";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Draft = { id: string | null; name: string; email: string; phone: string };
const emptyDraft: Draft = { id: null, name: "", email: "", phone: "" };

export default function CleanersManager({
  cleaners,
  onSave,
  onDelete,
}: {
  cleaners: Cleaner[];
  onSave: (cleaner: Cleaner) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const startEdit = (c: Cleaner | null) => {
    setDraft(c ? { ...c } : emptyDraft);
    setError(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const name = draft.name.trim();
    const email = draft.email.trim();
    if (!name) return setError("Add the cleaner's name.");
    if (!EMAIL_RE.test(email)) return setError("Add a valid email so jobs can be sent to them.");
    try {
      await onSave({ id: draft.id ?? crypto.randomUUID(), name, email, phone: draft.phone.trim() });
      setDraft(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the cleaner.");
    }
  };

  return (
    <div className="glass-card rounded-2xl p-6">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h3 className={sectionHeading}>Cleaners</h3>
        {!draft && (
          <button onClick={() => startEdit(null)} className={secondaryButton}>
            <Plus size={15} /> Add cleaner
          </button>
        )}
      </div>

      {draft && (
        <form onSubmit={submit} className="rounded-xl bg-gold-600/40 border border-pink-200 p-4 mb-4 space-y-3">
          <label className="block">
            <span className={labelClass}>Name</span>
            <input autoFocus value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. Aroha Smith" className={inputClass} />
          </label>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block">
              <span className={labelClass}>Email</span>
              <input type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} placeholder="aroha@example.com" className={inputClass} />
            </label>
            <label className="block">
              <span className={labelClass}>Phone</span>
              <input type="tel" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} placeholder="021 123 4567" className={inputClass} />
            </label>
          </div>
          {error && <p className="text-sm text-red-700">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" className={primaryButton}>
              {draft.id ? "Save changes" : "Add cleaner"}
            </button>
            <button type="button" onClick={() => setDraft(null)} className={iconButton} aria-label="Cancel">
              <X size={18} />
            </button>
          </div>
        </form>
      )}

      {cleaners.length === 0 && !draft ? (
        <div className="text-center py-8 text-gray-500 text-sm">
          <Users size={24} className="mx-auto mb-2 text-gray-400" />
          No cleaners yet. Add one, then set them as a property&apos;s default.
        </div>
      ) : (
        <ul className="divide-y divide-pink-100">
          {cleaners.map((c) => (
            <li key={c.id} className="py-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold text-gray-900 text-sm">{c.name}</p>
                <p className="flex items-center gap-1.5 text-xs text-gray-500 mt-0.5 truncate">
                  <Mail size={12} className="shrink-0" /> {c.email}
                </p>
                {c.phone && (
                  <p className="flex items-center gap-1.5 text-xs text-gray-500 mt-0.5">
                    <Phone size={12} className="shrink-0" /> {c.phone}
                  </p>
                )}
              </div>
              {confirmDelete === c.id ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => onDelete(c.id).finally(() => setConfirmDelete(null))}
                    className={`${smallButton} bg-red-600 text-white hover:bg-red-700`}
                  >
                    Delete
                  </button>
                  <button onClick={() => setConfirmDelete(null)} className={`${smallButton} text-gray-600 hover:bg-gold-600`}>
                    Keep
                  </button>
                </div>
              ) : (
                <div className="flex shrink-0">
                  <button onClick={() => startEdit(c)} className={iconButton} aria-label={`Edit ${c.name}`}>
                    <Pencil size={15} />
                  </button>
                  <button onClick={() => setConfirmDelete(c.id)} className={iconButton} aria-label={`Delete ${c.name}`}>
                    <Trash2 size={15} />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
