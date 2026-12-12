"use client";

import { dashboardPath } from "@/lib/dashboardPath";
import { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Lock, MailCheck, ShieldCheck } from "lucide-react";
import TurnstileWidget, { useTurnstileRequired, type TurnstileHandle } from "@/components/TurnstileWidget";
import { finishEnrolment, startEnrolment, turnOff, verifiedFactor, type MfaFactor } from "@/lib/supabase/mfa";
import DeleteAccountForm, { DeleteAccountExplainer } from "@/components/account/DeleteAccountForm";
import PasswordInput from "@/components/auth/PasswordInput";
import { usePlan } from "@/components/dashboard/PlanContext";
import { inputClass, labelClass, primaryButton, secondaryButton, sectionHeading } from "@/components/dashboard/cleaning/ui";
import { loadAccount, saveAccountDetails, type AccountDetails } from "@/lib/accounts/details";
import { ESSENTIAL_EMAILS, OPTIONAL_EMAILS, emailEnabled, type OptionalEmail } from "@/lib/email/categories";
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

function Card({ title, blurb, id, children }: { title: string; blurb?: string; id?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="glass-card rounded-2xl p-6 scroll-mt-24">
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
      window.history.replaceState(null, "", dashboardPath("/dashboard/account"));
    }
    reload();
  }, []);

  // The "Manage email settings" link in emails: /dashboard/account#email-settings.
  // The card only exists once the account has loaded, so scroll then.
  useEffect(() => {
    const hash = window.location.hash;
    if (account && (hash === "#email-settings" || hash === "#two-step")) {
      document.getElementById(hash.slice(1))?.scrollIntoView({ block: "start" });
    }
  }, [account]);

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
      <TwoStepCard />
      <EmailSettingsCard />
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
  // The current password is checked by signing in, which Supabase's bot
  // check (CAPTCHA protection) covers too.
  const [captchaToken, setCaptchaToken] = useState("");
  const turnstile = useRef<TurnstileHandle>(null);
  const captchaRequired = useTurnstileRequired();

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
        body: JSON.stringify({ currentPassword: current, newPassword: next, captchaToken }),
      });
      turnstile.current?.reset();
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
        <TurnstileWidget ref={turnstile} onToken={setCaptchaToken} />
        <button type="submit" disabled={saving || (captchaRequired && !captchaToken)} className={primaryButton}>
          {saving ? "Saving…" : "Change password"}
        </button>
        <StatusLine status={status} />
      </form>
    </Card>
  );
}

// Two-step verification (TOTP): set up with an authenticator app, then a
// code at every login. Required for admins (they're sent here from /admin).
function TwoStepCard() {
  const [factor, setFactor] = useState<MfaFactor | null | undefined>(undefined);
  const [setup, setSetup] = useState<{ factorId: string; qrCode: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const [forAdmin, setForAdmin] = useState(false);

  const load = () =>
    verifiedFactor()
      .then(setFactor)
      .catch(() => setFactor(null));
  useEffect(() => {
    setForAdmin(new URLSearchParams(window.location.search).get("setup2fa") === "admin");
    load();
  }, []);

  const begin = async () => {
    setBusy(true);
    setStatus(null);
    try {
      setSetup(await startEnrolment());
      setCode("");
    } catch (err) {
      setStatus({ kind: "error", text: errorText(err, "Couldn't start setting it up.") });
    } finally {
      setBusy(false);
    }
  };
  const finish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setup) return;
    setBusy(true);
    setStatus(null);
    try {
      await finishEnrolment(setup.factorId, code);
      setSetup(null);
      await load();
      setStatus({ kind: "ok", text: forAdmin ? "Two-step verification is on. You can open the admin pages now." : "Two-step verification is on. You'll be asked for a code each time you log in." });
    } catch (err) {
      setStatus({ kind: "error", text: errorText(err, "That code didn't work.") });
    } finally {
      setBusy(false);
    }
  };
  const off = async () => {
    if (!factor) return;
    setBusy(true);
    setStatus(null);
    try {
      await turnOff(factor.id);
      setConfirmOff(false);
      await load();
      setStatus({ kind: "ok", text: "Two-step verification is off." });
    } catch (err) {
      setStatus({ kind: "error", text: errorText(err, "Couldn't turn it off.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      id="two-step"
      title="Two-step verification"
      blurb="Optional: a code from an authenticator app (Google Authenticator, 1Password, Authy and the like) each time you log in."
    >
      {forAdmin && !factor && (
        <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          The admin pages need two-step verification. Set it up below, then open /admin again.
        </p>
      )}
      {factor === undefined ? (
        <p className="flex items-center gap-2 text-sm text-gray-500">
          <Loader2 size={16} className="animate-spin" /> Checking…
        </p>
      ) : factor ? (
        <div className="space-y-3 text-sm">
          <p className="flex items-center gap-2 text-green-800">
            <ShieldCheck size={16} className="shrink-0" /> On since {new Date(factor.createdAt).toLocaleDateString("en-NZ", { day: "numeric", month: "long", year: "numeric" })}.
          </p>
          <p className="text-gray-600">
            Lost your phone? Contact support from your account&apos;s email address and we&apos;ll turn it off once we&apos;ve
            checked it&apos;s you.
          </p>
          {confirmOff ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-gray-700">Turn it off? Logging in will only need your password.</span>
              <button type="button" onClick={off} disabled={busy} className={secondaryButton}>
                {busy ? "Turning off…" : "Yes, turn it off"}
              </button>
              <button type="button" onClick={() => setConfirmOff(false)} className="text-sm font-semibold text-gray-600 hover:text-gray-900 min-h-11 px-2">
                Keep it on
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmOff(true)} className={secondaryButton}>
              Turn off
            </button>
          )}
        </div>
      ) : setup ? (
        <form onSubmit={finish} className="max-w-md space-y-4 text-sm">
          <p className="text-gray-700">1. Scan this QR code with your authenticator app.</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- an SVG data URL from Supabase */}
          <img src={setup.qrCode} alt="QR code for your authenticator app" className="w-44 h-44 rounded-xl border border-gray-200 bg-white p-2" />
          <p className="text-gray-600">
            Can&apos;t scan it? Type this key into the app instead:{" "}
            <code className="break-all rounded bg-gray-100 px-1.5 py-0.5 text-gray-900">{setup.secret}</code>
          </p>
          <label className="block">
            <span className={labelClass}>2. Enter the 6-digit code it shows</span>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123 456"
              className={`${inputClass} tracking-widest max-w-[12rem]`}
              required
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={busy || code.replace(/\s/g, "").length !== 6} className={primaryButton}>
              {busy ? "Checking…" : "Turn on"}
            </button>
            <button type="button" onClick={() => setSetup(null)} className="text-sm font-semibold text-gray-600 hover:text-gray-900 min-h-11 px-2">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={begin} disabled={busy} className={primaryButton}>
          {busy ? "Starting…" : "Set up two-step verification"}
        </button>
      )}
      <StatusLine status={status} />
    </Card>
  );
}

// Account settings > Email settings: the optional emails can be turned
// off; essential ones are listed as always sent. Saved as each is switched.
function EmailSettingsCard() {
  const [settings, setSettings] = useState<Record<string, unknown> | null>(null);
  const [saving, setSaving] = useState<OptionalEmail | null>(null);
  const [status, setStatus] = useState<Status>(null);

  useEffect(() => {
    fetch("/api/account/email-settings", { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || "Couldn't load your email settings.");
        setSettings(body.settings ?? {});
      })
      .catch((err) => setStatus({ kind: "error", text: errorText(err, "Couldn't load your email settings.") }));
  }, []);

  const toggle = async (id: OptionalEmail, enabled: boolean) => {
    setSaving(id);
    setStatus(null);
    try {
      const res = await fetch("/api/account/email-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, enabled }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Couldn't save that.");
      setSettings(body.settings ?? {});
    } catch (err) {
      setStatus({ kind: "error", text: errorText(err, "Couldn't save that.") });
    } finally {
      setSaving(null);
    }
  };

  return (
    <Card id="email-settings" title="Email settings" blurb="Choose which emails you get. Changes save straight away.">
      <h4 className="text-sm font-display font-semibold text-gray-900">You can turn these off</h4>
      {settings === null && !status ? (
        <p className="mt-3 flex items-center gap-2 text-gray-500 text-sm">
          <Loader2 size={16} className="animate-spin" /> Loading…
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-pink-100">
          {OPTIONAL_EMAILS.map((e) => {
            const on = emailEnabled(settings, e.id);
            return (
              <li key={e.id} className="py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">{e.label}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{e.blurb}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={e.label}
                  disabled={settings === null || saving !== null}
                  onClick={() => toggle(e.id, !on)}
                  className={`relative shrink-0 inline-flex h-7 w-12 items-center rounded-full transition-colors disabled:opacity-50 ${on ? "bg-gray-900" : "bg-gray-300"}`}
                >
                  <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? "translate-x-6" : "translate-x-1"}`} />
                  <span className="sr-only">{on ? "On" : "Off"}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <h4 className="mt-5 text-sm font-display font-semibold text-gray-900">Always sent</h4>
      <p className="text-xs text-gray-500 mt-0.5">These are about your money, your account&apos;s security, or something that needs you before a guest arrives.</p>
      <ul className="mt-2 divide-y divide-pink-100">
        {ESSENTIAL_EMAILS.map((e) => (
          <li key={e.label} className="py-3 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-gray-900">{e.label}</p>
              <p className="text-xs text-gray-500 mt-0.5">{e.blurb}</p>
            </div>
            <span className="shrink-0 inline-flex items-center gap-1 text-xs font-medium text-gray-500">
              <Lock size={13} /> Always sent
            </span>
          </li>
        ))}
      </ul>
      <StatusLine status={status} />
    </Card>
  );
}

const RENEWING = ["active", "trialing", "past_due", "unpaid"];

function DeleteCard({ account }: { account: AccountDetails }) {
  const { openBilling } = usePlan();
  const [open, setOpen] = useState(false);
  // The server checks Stripe too; this is so the host knows before trying.
  const mustCancel = RENEWING.includes(account.subscriptionStatus) && !account.cancelAt;
  const goToBilling = (
    <button type="button" onClick={openBilling} className={secondaryButton}>
      Go to Billing
    </button>
  );

  return (
    <Card title="Delete my account">
      <DeleteAccountExplainer />

      {mustCancel ? (
        <div className="mt-4 rounded-xl border border-pink-200 bg-white px-4 py-3 text-sm text-gray-700">
          <p className="font-medium text-gray-900">Cancel your subscription first</p>
          <p className="mt-1 mb-3">
            Your subscription is still set to renew. Cancel it in Billing, then come back here to delete your account.
          </p>
          {goToBilling}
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
        <DeleteAccountForm onCancel={() => setOpen(false)} blockedAction={goToBilling} />
      )}
    </Card>
  );
}
