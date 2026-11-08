"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, MailCheck } from "lucide-react";
import PasswordInput from "@/components/auth/PasswordInput";
import { usePlan } from "@/components/dashboard/PlanContext";
import { inputClass, labelClass, primaryButton, secondaryButton, sectionHeading } from "@/components/dashboard/cleaning/ui";
import { loadAccount, saveAccountDetails, type AccountDetails } from "@/lib/accounts/details";
import { MIN_PASSWORD_LENGTH } from "@/lib/signup/source";
import { browserSupabase } from "@/lib/supabase/browser";
import { authCallbackUrl } from "@/lib/supabase/redirects";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Status = { kind: "ok" | "error"; text: string } | null;

function StatusLine({ status }: { status: Status }) {
  if (!status) return null;
  const ok = status.kind === "ok";
  return (
    <p
      role={ok ? "status" : "alert"}
      className={`mt-3 flex items-start gap-2 text-sm ${ok ? "text-green-800" : "text-red-700"}`}
    >
      {ok ? <CheckCircle2 size={16} className="shrink-0 mt-0.5" /> : <AlertCircle size={16} className="shrink-0 mt-0.5" />}
      {status.text}
    </p>
  );
}

function Card({ title, blurb, children }: { title: string; blurb?: string; children: React.ReactNode }) {
  return (
    <section className="glass-card rounded-2xl p-6">
      <h3 className={sectionHeading}>{title}</h3>
      {blurb && <p className="text-sm text-gray-500 mt-1">{blurb}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

const errorText = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

// Dashboard > Account (/dashboard/account).
export default function AccountSettings() {
  const [account, setAccount] = useState<AccountDetails | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // ?email=… from /auth/callback after an email-change link.
  const [emailLink, setEmailLink] = useState<string | null>(null);

  const reload = () =>
    loadAccount()
      .then(setAccount)
      .catch((err) => setLoadError(errorText(err, "Couldn't load your account.")));

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const email = params.get("email");
    if (email) {
      setEmailLink(email);
      window.history.replaceState(null, "", "/dashboard/account");
    }
    reload();
  }, []);

  if (loadError) {
    return (
      <div className="glass-card rounded-2xl p-6 text-sm text-red-700 flex items-start gap-2">
        <AlertCircle size={16} className="shrink-0 mt-0.5" /> {loadError}
      </div>
    );
  }
  if (!account) {
    return (
      <p className="flex items-center gap-2 text-gray-500 text-sm">
        <Loader2 size={16} className="animate-spin" /> Loading your account…
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <DetailsCard account={account} onSaved={reload} />
      <EmailCard account={account} linkResult={emailLink} onChanged={reload} />
      <PasswordCard />
      <DeleteCard account={account} />
    </div>
  );
}

function DetailsCard({ account, onSaved }: { account: AccountDetails; onSaved: () => void }) {
  const [name, setName] = useState(account.name);
  const [phone, setPhone] = useState(account.phone);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<Status>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    const next = { name: name.trim(), phone: phone.trim() };
    if (!next.name) return setStatus({ kind: "error", text: "Add your name." });
    setSaving(true);
    try {
      await saveAccountDetails(next);
      setStatus({ kind: "ok", text: "Saved. Your details in the Cleaning Scheduler are updated too." });
      onSaved();
    } catch (err) {
      setStatus({ kind: "error", text: errorText(err, "Couldn't save your details.") });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="Your details" blurb="Also shown to cleaners in job emails (Cleaning Scheduler > Your details).">
      <form onSubmit={submit}>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block">
            <span className={labelClass}>Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={100} required className={inputClass} />
          </label>
          <label className="block">
            <span className={labelClass}>Phone</span>
            <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" placeholder="021 123 4567" maxLength={40} className={inputClass} />
          </label>
        </div>
        <button type="submit" disabled={saving} className={`${primaryButton} mt-4`}>
          {saving ? "Saving…" : "Save details"}
        </button>
        <StatusLine status={status} />
      </form>
    </Card>
  );
}

function EmailCard({
  account,
  linkResult,
  onChanged,
}: {
  account: AccountDetails;
  linkResult: string | null;
  onChanged: () => void;
}) {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<Status>(() => {
    if (linkResult === "expired") return { kind: "error", text: "That link has expired or was already used. Request the change again below." };
    if (linkResult !== "confirmed" && linkResult !== "partial") return null;
    return account.newEmail
      ? { kind: "ok", text: `Link confirmed. Now open the link sent to the other address to finish changing to ${account.newEmail}.` }
      : { kind: "ok", text: `Your email is now ${account.email}.` };
  });
  const [sentTo, setSentTo] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    const next = email.trim().toLowerCase();
    if (!EMAIL_RE.test(next)) return setStatus({ kind: "error", text: "Enter a valid email address." });
    if (next === account.email.toLowerCase()) return setStatus({ kind: "error", text: "That's already your email." });
    setSending(true);
    try {
      const { error } = await browserSupabase().auth.updateUser(
        { email: next },
        { emailRedirectTo: authCallbackUrl("/dashboard/account?email=confirmed") }
      );
      if (error) {
        if (error.name === "AuthSessionMissingError") throw new Error("You've been logged out. Please log in again.");
        if (error.code === "email_exists") throw new Error("There's already an account with that email.");
        if (error.status === 429) throw new Error("Too many emails sent. Please wait a few minutes and try again.");
        throw error;
      }
      setSentTo(next);
      setEmail("");
      onChanged();
    } catch (err) {
      setStatus({ kind: "error", text: errorText(err, "Couldn't start the email change.") });
    } finally {
      setSending(false);
    }
  };

  const pending = sentTo ?? account.newEmail;

  return (
    <Card title="Email" blurb="The email you log in with. Receipts and account emails go here.">
      <p className="text-sm text-gray-700">
        Current email: <span className="font-medium text-gray-900">{account.email}</span>
      </p>

      {pending && (
        <div role="status" className="mt-4 rounded-xl bg-gold-600/40 border border-pink-200 px-4 py-3 text-sm text-gray-800 flex items-start gap-3">
          <MailCheck size={18} className="shrink-0 mt-0.5" />
          <div>
            <p className="font-medium text-gray-900">Check your new inbox</p>
            <p className="mt-1">
              We&apos;ve sent a confirmation link to <span className="font-medium">{pending}</span>. For your security
              we&apos;ve also sent one to {account.email}. Open both links (on any device) to finish. Until then, keep
              logging in with {account.email}.
            </p>
          </div>
        </div>
      )}

      <form onSubmit={submit} className="mt-4">
        <label className="block">
          <span className={labelClass}>New email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={254} required className={inputClass} />
        </label>
        <button type="submit" disabled={sending} className={`${primaryButton} mt-4`}>
          {sending ? "Sending…" : "Change email"}
        </button>
        <StatusLine status={status} />
      </form>
    </Card>
  );
}

function PasswordCard() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<Status>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    if (!current) return setStatus({ kind: "error", text: "Enter your current password." });
    if (next.length < MIN_PASSWORD_LENGTH) {
      return setStatus({ kind: "error", text: `Your new password needs at least ${MIN_PASSWORD_LENGTH} characters.` });
    }
    if (next !== confirm) return setStatus({ kind: "error", text: "Those new passwords don't match." });
    setSaving(true);
    try {
      const res = await fetch("/api/account/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Couldn't change your password.");
      setCurrent("");
      setNext("");
      setConfirm("");
      setStatus({ kind: "ok", text: "Password changed. You've been logged out everywhere else." });
    } catch (err) {
      setStatus({ kind: "error", text: errorText(err, "Couldn't change your password.") });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="Password">
      <form onSubmit={submit} className="max-w-md space-y-3">
        <label className="block">
          <span className={labelClass}>Current password</span>
          <PasswordInput value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
        </label>
        <label className="block">
          <span className={labelClass}>New password</span>
          <PasswordInput value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required />
          <span className="block text-gray-400 text-xs mt-1.5">At least {MIN_PASSWORD_LENGTH} characters.</span>
        </label>
        <label className="block">
          <span className={labelClass}>Confirm new password</span>
          <PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
        </label>
        <button type="submit" disabled={saving} className={primaryButton}>
          {saving ? "Saving…" : "Change password"}
        </button>
        <StatusLine status={status} />
      </form>
    </Card>
  );
}

const RENEWING = ["active", "trialing", "past_due", "unpaid"];

function DeleteCard({ account }: { account: AccountDetails }) {
  const { openBilling } = usePlan();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  // The server checks Stripe too; this is so the host knows before trying.
  const mustCancel = RENEWING.includes(account.subscriptionStatus) && !account.cancelAt;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    if (typed !== "DELETE") return setStatus({ kind: "error", text: "Type DELETE in capitals to confirm." });
    setDeleting(true);
    try {
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: typed }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Couldn't delete your account.");
      // The login no longer exists; clear this browser's session and leave.
      await browserSupabase().auth.signOut({ scope: "local" }).catch(() => {});
      window.location.assign("/login?deleted=1");
    } catch (err) {
      setStatus({ kind: "error", text: errorText(err, "Couldn't delete your account.") });
      setDeleting(false);
    }
  };

  return (
    <Card title="Delete my account">
      <div className="text-sm text-gray-600 space-y-2">
        <p>
          This permanently deletes your login and everything in Host Tools: properties, cleaners, cleaning jobs and
          messages, house info, AI Guest Replies, listing drafts and usage. It can&apos;t be undone.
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

      {mustCancel ? (
        <div className="mt-4 rounded-xl border border-pink-200 bg-white px-4 py-3 text-sm text-gray-700">
          <p className="font-medium text-gray-900">Cancel your subscription first</p>
          <p className="mt-1">
            Your subscription is still set to renew. Cancel it in Billing, then come back here to delete your account.
          </p>
          <button type="button" onClick={openBilling} className={`${secondaryButton} mt-3`}>
            Go to Billing
          </button>
        </div>
      ) : !open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`${secondaryButton} mt-4 text-red-700 border-red-200 hover:bg-red-50`}
        >
          Delete my account
        </button>
      ) : (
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
            <button type="button" onClick={() => { setOpen(false); setTyped(""); setStatus(null); }} className={secondaryButton}>
              Cancel
            </button>
          </div>
          <StatusLine status={status} />
        </form>
      )}
    </Card>
  );
}
