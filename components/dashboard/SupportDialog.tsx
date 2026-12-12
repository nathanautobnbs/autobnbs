"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, ImagePlus, X } from "lucide-react";
import { inputClass, labelClass, primaryButton, secondaryButton } from "@/components/dashboard/cleaning/ui";
import Overlay from "./Overlay";
import TurnstileWidget, { useTurnstileRequired, type TurnstileHandle } from "@/components/TurnstileWidget";

const MAX_SCREENSHOT_BYTES = 4 * 1024 * 1024;

// "Contact support" in the dashboard sidebar: subject, message and an
// optional screenshot, sent to /api/support. Escape or the backdrop closes it.
export default function SupportDialog({ onClose }: { onClose: () => void }) {
  const titleId = useId();
  const firstFieldRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ confirmationSent: boolean } | null>(null);
  const [captchaToken, setCaptchaToken] = useState("");
  const turnstile = useRef<TurnstileHandle>(null);
  const captchaRequired = useTurnstileRequired();

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    firstFieldRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => e.key === "Escape" && onCloseRef.current();
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previous?.focus();
    };
  }, []);

  const pickFile = (picked: File | null) => {
    setError(null);
    if (picked && !picked.type.startsWith("image/")) return setError("The screenshot needs to be an image.");
    if (picked && picked.size > MAX_SCREENSHOT_BYTES) return setError("The screenshot needs to be under 4 MB.");
    setFile(picked);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!subject.trim() || !message.trim()) return setError("Add a subject and a message.");
    setSending(true);
    try {
      const form = new FormData();
      form.set("subject", subject.trim());
      form.set("message", message.trim());
      if (file) form.set("screenshot", file);
      form.set("turnstileToken", captchaToken);
      const res = await fetch("/api/support", { method: "POST", body: form });
      turnstile.current?.reset();
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Couldn't send your message.");
      setSent({ confirmationSent: body.confirmationSent !== false });
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Couldn't send your message.");
    } finally {
      setSending(false);
    }
  };

  return (
    <Overlay>
      <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4">
        <div className="absolute inset-0 bg-gray-900/40" onClick={onClose} aria-hidden />
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="relative w-full sm:max-w-lg max-h-[100dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white border border-pink-200 shadow-2xl p-6"
        >
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h2 id={titleId} className="font-display font-bold text-lg text-gray-900">
                Contact support
              </h2>
              <p className="text-sm text-gray-500 mt-0.5">We usually reply by email within one business day.</p>
            </div>
            <button
              onClick={onClose}
              className="-mr-2 -mt-2 w-11 h-11 shrink-0 flex items-center justify-center rounded-full text-gray-500 hover:bg-gold-600 hover:text-gray-900"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>

          {sent ? (
            <div role="status">
              <p className="flex items-start gap-2 text-sm text-green-800">
                <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
                Thanks, your message is on its way to our team.
                {sent.confirmationSent ? " We've emailed you a copy." : ""}
              </p>
              <button onClick={onClose} className={`${primaryButton} mt-5`}>
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <label className="block">
                <span className={labelClass}>Subject</span>
                <input
                  ref={firstFieldRef}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  maxLength={150}
                  required
                  placeholder="e.g. Cleaner didn't get the job email"
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className={labelClass}>Message</span>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  maxLength={5000}
                  required
                  rows={6}
                  placeholder="What happened, and what were you trying to do?"
                  className={`${inputClass} resize-y`}
                />
              </label>
              <div>
                <span className={labelClass}>Screenshot (optional)</span>
                {file ? (
                  <div className="flex items-center gap-2 text-sm text-gray-700">
                    <span className="truncate">{file.name}</span>
                    <button
                      type="button"
                      onClick={() => setFile(null)}
                      className="w-11 h-11 shrink-0 flex items-center justify-center rounded-full text-gray-500 hover:bg-gold-600"
                      aria-label="Remove screenshot"
                    >
                      <X size={16} />
                    </button>
                  </div>
                ) : (
                  <label className={`${secondaryButton} cursor-pointer`}>
                    <ImagePlus size={16} /> Add a screenshot
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/gif,image/webp"
                      className="sr-only"
                      onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                )}
                <p className="text-xs text-gray-400 mt-1.5">PNG, JPG, GIF or WebP, up to 4 MB.</p>
              </div>
              <p className="text-xs text-gray-500">
                We&apos;ll include your name, email, account id and plan so we can look into it.
              </p>
              {error && (
                <p role="alert" className="flex items-start gap-2 text-sm text-red-700">
                  <AlertCircle size={16} className="shrink-0 mt-0.5" /> {error}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <TurnstileWidget ref={turnstile} onToken={setCaptchaToken} className="basis-full" />
                <button type="submit" disabled={sending || (captchaRequired && !captchaToken)} className={primaryButton}>
                  {sending ? "Sending…" : "Send message"}
                </button>
                <button type="button" onClick={onClose} className={secondaryButton}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </Overlay>
  );
}
