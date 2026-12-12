"use client";

import { useState } from "react";
import DeleteAccountForm, { DeleteAccountExplainer } from "@/components/account/DeleteAccountForm";
import { secondaryButton } from "@/components/dashboard/cleaning/ui";

// /subscribe: hosts who never subscribed, or whose subscription has ended,
// can't reach Account settings, so they can delete their account here.
// A subscription that's still renewing (e.g. unpaid, with Stripe retrying)
// must be cancelled first; the Stripe portal can do that from here.
export default function DeleteAccountSection({ canCancel }: { canCancel: boolean }) {
  const [open, setOpen] = useState(false);
  const [opening, setOpening] = useState(false);
  const [portalError, setPortalError] = useState("");

  const cancelSubscription = async () => {
    setOpening(true);
    setPortalError("");
    try {
      const res = await fetch("/api/billing/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.url) throw new Error(body.error || "Couldn't open billing.");
      window.location.assign(body.url);
    } catch (err) {
      setPortalError(err instanceof Error ? err.message : "Couldn't open billing.");
      setOpening(false);
    }
  };

  if (!open) {
    return (
      <p className="text-center text-xs text-gray-400">
        Don&apos;t want Host Tools after all?{" "}
        <button type="button" onClick={() => setOpen(true)} className="underline hover:text-gray-600">
          Delete my account
        </button>
      </p>
    );
  }

  return (
    <section className="max-w-xl mx-auto rounded-2xl border border-gray-900/10 bg-white p-6">
      <h2 className="font-display font-bold text-lg text-gray-900 mb-3">Delete my account</h2>
      <DeleteAccountExplainer />
      <DeleteAccountForm
        onCancel={() => setOpen(false)}
        blockedAction={
          canCancel ? (
            <>
              <button type="button" onClick={cancelSubscription} disabled={opening} className={secondaryButton}>
                {opening ? "Opening…" : "Cancel my subscription"}
              </button>
              {portalError && <p className="mt-2 text-sm text-red-700">{portalError}</p>}
            </>
          ) : null
        }
      />
    </section>
  );
}
