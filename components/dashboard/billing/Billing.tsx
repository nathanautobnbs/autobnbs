"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CalendarDays, Check, CheckCircle2, CreditCard, House, Info, Loader2, Video, XCircle } from "lucide-react";
import { formatDate } from "@/lib/cleaning/dates";
import { HOST_TOOLS_PLAN, INCLUDED_TOOLS, formatPrice, gstLabel, monthlyTotal, priceBreakdown } from "@/lib/billing/plans";
import { billingSource, type Subscription, type SubscriptionStatus } from "@/lib/billing/source";
import { firstOfNextMonth, usageRepository, type WalkthroughUsage } from "@/lib/billing/usage";
import PropertyStepper from "@/components/pricing/PropertyStepper";
import { primaryButton, secondaryButton, sectionHeading } from "../cleaning/ui";

const STATUS: Record<SubscriptionStatus, { label: string; className: string }> = {
  active: { label: "Active", className: "bg-emerald-50 text-emerald-800 border border-emerald-200" },
  past_due: { label: "Payment overdue", className: "bg-red-50 text-red-800 border border-red-200" },
  cancelled: { label: "Cancelled", className: "bg-gray-900/8 text-gray-600 border border-gray-900/15" },
};

export default function Billing() {
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [usage, setUsage] = useState<WalkthroughUsage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([billingSource.getSubscription(), usageRepository.loadWalkthroughUsage()])
      .then(([s, u]) => {
        setSubscription(s);
        setUsage(u);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Couldn't load your plan."));
  }, []);

  if (!subscription || !usage) {
    return error ? (
      <div className="glass-card rounded-2xl p-6 flex items-center gap-2 text-sm text-red-700">
        <AlertCircle size={16} /> {error}
      </div>
    ) : (
      <div className="glass-card rounded-2xl p-10 flex items-center justify-center gap-2 text-sm text-gray-500">
        <Loader2 size={18} className="animate-spin" /> Loading your plan…
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PlanSummary subscription={subscription} />
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <ChangePlan subscription={subscription} onUpdated={setSubscription} />
        <UsageCard usage={usage} />
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <IncludedCard />
        <AccountCard />
      </div>
      {!billingSource.live && (
        <p className="text-xs text-gray-400 text-center">
          Billing isn&apos;t connected yet. This plan is sample data and you won&apos;t be charged.
        </p>
      )}
    </div>
  );
}

function PlanSummary({ subscription }: { subscription: Subscription }) {
  const status = STATUS[subscription.status];
  const n = subscription.properties;
  return (
    <div className="glass-card rounded-2xl p-6">
      <div className="flex items-start justify-between gap-3 mb-5">
        <div>
          <h3 className={sectionHeading}>{HOST_TOOLS_PLAN.name} plan</h3>
          <p className="text-gray-500 text-sm mt-0.5">Billed monthly in {HOST_TOOLS_PLAN.currency}.</p>
        </div>
        <span className={`shrink-0 text-xs font-display font-semibold px-2.5 py-1 rounded-full ${status.className}`}>
          {status.label}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <SummaryTile icon={House} label="Properties" value={String(n)} />
        <SummaryTile
          icon={CreditCard}
          label="Monthly total"
          value={
            <>
              {formatPrice(monthlyTotal(n))} <Gst />
            </>
          }
          note={n > 1 ? priceBreakdown(n) : `${formatPrice(HOST_TOOLS_PLAN.firstPropertyPrice)} for your first property`}
        />
        <SummaryTile icon={CalendarDays} label="Next billing date" value={formatDate(subscription.nextBillingDate)} />
      </div>
    </div>
  );
}

function SummaryTile({
  icon: Icon,
  label,
  value,
  note,
}: {
  icon: typeof House;
  label: string;
  value: React.ReactNode;
  note?: string;
}) {
  return (
    <div className="rounded-xl bg-navy-800 border border-pink-100 p-4 flex items-start gap-3">
      <div className="w-10 h-10 rounded-xl bg-gold-600 flex items-center justify-center shrink-0">
        <Icon size={19} className="text-gray-900" />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-gray-500">{label}</p>
        <p className="font-display font-bold text-xl text-gray-900 mt-0.5">{value}</p>
        {note && <p className="text-xs text-gray-500 mt-0.5">{note}</p>}
      </div>
    </div>
  );
}

function Gst() {
  return <span className="text-xs font-sans font-medium text-gray-500">{gstLabel()}</span>;
}

function ChangePlan({ subscription, onUpdated }: { subscription: Subscription; onUpdated: (s: Subscription) => void }) {
  const [count, setCount] = useState(subscription.properties);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const current = subscription.properties;
  const difference = monthlyTotal(count) - monthlyTotal(current);

  const update = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const updated = await billingSource.updateProperties(count);
      onUpdated(updated);
      setMessage({
        ok: true,
        text: billingSource.live
          ? `Plan updated to ${updated.properties} ${updated.properties === 1 ? "property" : "properties"}.`
          : `Plan updated to ${updated.properties} ${updated.properties === 1 ? "property" : "properties"} (sample only, no charge).`,
      });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Couldn't update your plan." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="glass-card rounded-2xl p-6 flex flex-col">
      <h3 className={sectionHeading}>Change number of properties</h3>
      <p className="text-gray-500 text-sm mt-0.5 mb-5">
        {formatPrice(HOST_TOOLS_PLAN.firstPropertyPrice)} for the first property, then{" "}
        {formatPrice(HOST_TOOLS_PLAN.additionalPropertyPrice)} for each extra one, per month {gstLabel()}.
      </p>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PropertyStepper
          value={count}
          onChange={(n) => {
            setCount(n);
            setMessage(null);
          }}
        />
        <div className="text-right">
          <p className="font-display font-extrabold text-3xl text-gray-900 tabular-nums">
            {formatPrice(monthlyTotal(count))}
            <span className="text-sm font-sans font-medium text-gray-500"> /month {gstLabel()}</span>
          </p>
          <p className="text-xs text-gray-500 mt-0.5">{priceBreakdown(count)}</p>
        </div>
      </div>
      <div className="mt-auto pt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-600" aria-live="polite">
          {difference === 0
            ? "This is your current plan."
            : `${difference > 0 ? "+" : "−"}${formatPrice(Math.abs(difference))} a month compared with now.`}
        </p>
        <button onClick={update} disabled={count === current || saving} className={primaryButton}>
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
          Update plan
        </button>
      </div>
      {message && (
        <p className={`text-sm mt-3 flex items-center gap-1.5 ${message.ok ? "text-emerald-700" : "text-red-700"}`}>
          {message.ok ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />} {message.text}
        </p>
      )}
    </div>
  );
}

function UsageCard({ usage }: { usage: WalkthroughUsage }) {
  const percent = Math.min(100, (usage.used / usage.limit) * 100);
  const full = usage.remaining === 0;
  return (
    <div className="glass-card rounded-2xl p-6">
      <h3 className={sectionHeading}>Usage this month</h3>
      <p className="text-gray-500 text-sm mt-0.5 mb-5">Walkthrough videos are shared across all your properties.</p>
      <div className="flex items-center gap-3 mb-3">
        <div className="w-10 h-10 rounded-xl bg-gold-600 flex items-center justify-center shrink-0">
          <Video size={19} className="text-gray-900" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-gray-900">Walkthrough videos</p>
          <p className="text-xs text-gray-500">Resets on {formatDate(firstOfNextMonth())}</p>
        </div>
        <p className="font-display font-bold text-xl text-gray-900 tabular-nums">
          {usage.used} <span className="text-sm font-sans font-medium text-gray-500">of {usage.limit}</span>
        </p>
      </div>
      <div
        className="h-2.5 rounded-full bg-navy-700 overflow-hidden"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={usage.limit}
        aria-valuenow={usage.used}
        aria-label="Walkthrough videos used this month"
      >
        <div className={`h-full rounded-full ${full ? "bg-red-600" : "bg-gray-900"}`} style={{ width: `${percent}%` }} />
      </div>
      <p className={`text-xs mt-2 ${full ? "text-red-700" : "text-gray-500"}`}>
        {full
          ? "You've used all your videos for this month."
          : `${usage.remaining} ${usage.remaining === 1 ? "video" : "videos"} left this month.`}
      </p>
    </div>
  );
}

function IncludedCard() {
  return (
    <div className="glass-card rounded-2xl p-6">
      <h3 className={sectionHeading}>What&apos;s included</h3>
      <p className="text-gray-500 text-sm mt-0.5 mb-4">Every tool, for every property on your plan.</p>
      <ul className="space-y-3">
        {INCLUDED_TOOLS.map((t) => (
          <li key={t.name} className="flex items-start gap-3 text-sm">
            <CheckCircle2 size={16} className="text-gray-900 shrink-0 mt-0.5" />
            <span>
              <span className="font-medium text-gray-900">{t.name}</span>
              <span className="text-gray-500"> · {t.detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AccountCard() {
  const [note, setNote] = useState<string | null>(null);

  const open = async (getUrl: () => Promise<string | null>) => {
    const url = await getUrl().catch(() => null);
    if (url) window.location.href = url;
    else setNote("Payments aren't connected yet, so there's nothing to change here for now.");
  };

  return (
    <div className="glass-card rounded-2xl p-6 flex flex-col">
      <h3 className={sectionHeading}>Payment and subscription</h3>
      <p className="text-gray-500 text-sm mt-0.5 mb-5">Update your card or cancel your subscription.</p>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => open(billingSource.paymentMethodUrl)} className={secondaryButton}>
          <CreditCard size={16} /> Manage payment method
        </button>
        <button
          onClick={() => open(billingSource.cancelUrl)}
          className={`${secondaryButton} text-red-700 hover:bg-red-50`}
        >
          <XCircle size={16} /> Cancel subscription
        </button>
      </div>
      {note && (
        <p className="text-sm text-gray-600 mt-4 flex items-start gap-1.5">
          <Info size={14} className="shrink-0 mt-0.5" /> {note}
        </p>
      )}
    </div>
  );
}
