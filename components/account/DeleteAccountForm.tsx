"use client";

import { useState } from "react";
import { AlertCircle } from "lucide-react";
import { inputClass, labelClass, primaryButton, secondaryButton } from "@/components/dashboard/cleaning/ui";
import { browserSupabase } from "@/lib/supabase/browser";

// The type-DELETE confirmation behind "Delete my account", used by Account
// settings and by /subscribe (hosts with no subscription, or one that's
// ended, can't reach the dashboard). The server refuses while a
// subscription is still set to renew; `blockedAction` is shown with that
// message (e.g. a way to cancel it).
export default function DeleteAccountForm({
  onCancel,
  blockedAction,
}: {
  onCancel: () => void;
  blockedAction?: React.ReactNode;
}) {
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBlocked(false);
    if (typed !== "DELETE") return setError("Type DELETE in capitals to confirm.");
    setDeleting(true);
    try {
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: typed }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBlocked(body.code === "subscription_active");
        throw new Error(body.error || "Couldn't delete your account.");
      }
      // The login no longer exists; clear this browser's session and leave.
      await browserSupabase().auth.signOut({ scope: "local" }).catch(() => {});
      window.location.assign("/login?deleted=1");
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Couldn't delete your account.");
      setDeleting(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-4 max-w-md">
      <label className="block">
        <span className={labelClass}>
          Type <span className="font-mono font-semibold text-gray-900">DELETE</span> to confirm
        </span>
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          className={inputClass}
        />
      </label>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={deleting || typed !== "DELETE"}
          className={`${primaryButton} bg-red-700 hover:bg-red-800`}
        >
          {deleting ? "Deleting…" : "Permanently delete my account"}
        </button>
        <button type="button" onClick={onCancel} className={secondaryButton}>
          Cancel
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-red-700">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          {error}
        </p>
      )}
      {blocked && blockedAction && <div className="mt-3">{blockedAction}</div>}
    </form>
  );
}

// What deleting removes, shown above the confirmation.
export function DeleteAccountExplainer() {
  return (
    <div className="text-sm text-gray-600 space-y-2">
      <p>
        This permanently deletes your login and everything in Host Tools: properties, cleaners, cleaning jobs and
        messages, house info, AI Guest Replies, listing drafts, support requests and usage. It can&apos;t be undone.
      </p>
      <p>
        As our{" "}
        <a href="/privacy#retention" className="underline text-gray-900">
          Privacy Policy
        </a>{" "}
        explains, we keep billing and transaction records for seven years because New Zealand tax law requires it.
        Stripe keeps its own payment records.
      </p>
    </div>
  );
}
