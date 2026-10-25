"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CalendarDays,
  Check,
  CheckCircle2,
  CreditCard,
  House,
  Info,
  Loader2,
  Mail,
  Sparkles,
  Wand2,
  RotateCcw,
  Video,
  XCircle,
} from "lucide-react";
import { formatDate } from "@/lib/cleaning/dates";
import {
  FOUNDING_OFFER,
  HOST_TOOLS_PLAN,
  formatPrice,
  gstLabel,
  monthlyTotal,
  priceBreakdownWithGst,
  priceWithGst,
} from "@/lib/billing/plans";
import { INCLUDED_TOOLS } from "@/lib/billing/includedTools";
import { billingSource, type Subscription, type SubscriptionStatus } from "@/lib/billing/source";
import { usageRepository, type AllUsage } from "@/lib/billing/usage";
import { USAGE_METRICS, USAGE_METRIC_IDS, formatCount, type UsageMetric } from "@/lib/billing/usageLimits";
import { resetLabel } from "../usage/UsageBadge";
import PropertyStepper from "@/components/pricing/PropertyStepper";
import { usePlan } from "../PlanContext";
import { primaryButton, secondaryButton, sectionHeading } from "../cleaning/ui";

const STATUS: Record<SubscriptionStatus, { label: string; className: string }> = {
  active: { label: "Active", className: "bg-emerald-50 text-emerald-800 border border-emerald-200" },
  trialing: { label: "Trial", className: "bg-emerald-50 text-emerald-800 border border-emerald-200" },
  past_due: { label: "Payment overdue", className: "bg-red-50 text-red-800 border border-red-200" },
  unpaid: { label: "Unpaid", className: "bg-red-50 text-red-800 border border-red-200" },
  cancelled: { label: "Cancelled", className: "bg-gray-900/8 text-gray-600 border border-gray-900/15" },
  none: { label: "No plan", className: "bg-gray-900/8 text-gray-600 border border-gray-900/15" },
};

const pluralProperties = (n: number) => `${n} ${n === 1 ? "property" : "properties"}`;

export default function Billing() {
  // undefined while loading; null means the host has never subscribed.
  const [subscription, setSubscription] = useState<Subscription | null | undefined>(undefined);
  const [usage, setUsage] = useState<AllUsage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { setPropertyLimit } = usePlan();

  useEffect(() => {
    Promise.all([billingSource.getSubscription(), usageRepository.load()])
      .then(([s, u]) => {
        setSubscription(s);
        setUsage(u);
        if (s) setPropertyLimit(s.slots);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Couldn't load your plan."));
  }, [setPropertyLimit]);

  const updated = (s: Subscription) => {
    setSubscription(s);
    setPropertyLimit(s.slots);
  };

  if (subscription === undefined || !usage) {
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

  if (!subscription) {
    return (
      <div className="glass-card rounded-2xl p-8 text-center">
        <p className="text-gray-700 text-sm mb-4">You don&apos;t have a {HOST_TOOLS_PLAN.name} subscription yet.</p>
        <Link href="/subscribe" className={primaryButton}>
          Choose your plan
        </Link>
      </div>
    );
  }

  const live = subscription.status === "active" || subscription.status === "trialing" || subscription.status === "past_due";

  return (
    <div className="space-y-5">
      {(subscription.status === "past_due" || subscription.status === "unpaid") && <PaymentProblem />}
      <PlanSummary subscription={subscription} />
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {live ? (
          <ChangePlan subscription={subscription} onUpdated={updated} />
        ) : (
          <div className="glass-card rounded-2xl p-6">
            <h3 className={sectionHeading}>Change number of properties</h3>
            <p className="text-gray-500 text-sm mt-0.5 mb-5">Your subscription has ended. Start a new one to keep using Host Tools.</p>
            <Link href="/subscribe" className={primaryButton}>
              Resubscribe
            </Link>
          </div>
        )}
        <UsageCard usage={usage} />
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <IncludedCard />
        <AccountCard subscription={subscription} />
      </div>
    </div>
  );
}

function PaymentProblem() {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 flex flex-wrap items-center gap-3 text-sm text-red-800">
      <AlertCircle size={16} className="shrink-0" />
      <p className="flex-1 min-w-[12rem]">
        {error ?? "Your last payment didn't go through. Update your payment method so your plan keeps running."}
      </p>
      <button
        onClick={async () => {
          setOpening(true);
          try {
            window.location.href = await billingSource.paymentMethodUrl();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't open the billing portal.");
            setOpening(false);
          }
        }}
        disabled={opening}
        className={secondaryButton}
      >
        {opening ? <Loader2 size={16} className="animate-spin" /> : <CreditCard size={16} />} Update payment method
      </button>
    </div>
  );
}

function PlanSummary({ subscription }: { subscription: Subscription }) {
  const status = STATUS[subscription.status];
  const n = subscription.properties;
  const ending = subscription.cancelAt;
  return (
    <div className="glass-card rounded-2xl p-6">
      <div className="flex items-start justify-between gap-3 mb-5">
        <div>
          <h3 className={sectionHeading}>{HOST_TOOLS_PLAN.name} plan</h3>
          <p className="text-gray-500 text-sm mt-0.5">Billed monthly in {HOST_TOOLS_PLAN.currency}.</p>
          {subscription.foundingMember && (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-gray-900 text-white text-xs font-display font-semibold px-3 py-1">
              <Sparkles size={13} className="text-gold-500" />
              {FOUNDING_OFFER.name}: {formatPrice(subscription.prices.first)}/month for life
            </p>
          )}
        </div>
        <span className={`shrink-0 text-xs font-display font-semibold px-2.5 py-1 rounded-full ${status.className}`}>
          {ending && subscription.status !== "cancelled" ? "Cancelling" : status.label}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <SummaryTile
          icon={House}
          label="Properties"
          value={String(subscription.slots)}
          note={
            subscription.slots > n && subscription.nextBillingDate
              ? `Drops to ${n} on ${formatDate(subscription.nextBillingDate)}`
              : undefined
          }
        />
        <SummaryTile
          icon={CreditCard}
          label="Monthly total"
          value={
            <>
              {formatPrice(subscription.monthlyTotal)} <Gst />
            </>
          }
          note={
            n > 1
              ? priceBreakdownWithGst(n, subscription.prices)
              : `${priceWithGst(subscription.prices.first)} for your first property`
          }
        />
        <SummaryTile
          icon={CalendarDays}
          label={ending ? "Plan ends" : "Next billing date"}
          value={
            ending
              ? formatDate(ending)
              : subscription.nextBillingDate
                ? formatDate(subscription.nextBillingDate)
                : "—"
          }
          note={ending ? "You won't be charged again." : undefined}
        />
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
  return <span className="text-xs font-sans font-medium text-gray-500">/month {gstLabel()}</span>;
}

function ChangePlan({ subscription, onUpdated }: { subscription: Subscription; onUpdated: (s: Subscription) => void }) {
  const [count, setCount] = useState(subscription.properties);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const current = subscription.properties;
  const nextBill = subscription.nextBillingDate ? formatDate(subscription.nextBillingDate) : null;
  // Added properties are charged in full now, except slots still held
  // after a removal (already paid for this period).
  const chargeUnits = Math.max(0, count - subscription.slots);
  const chargeNow = chargeUnits * HOST_TOOLS_PLAN.additionalPropertyPrice;
  // The subscription's own prices: an older price, or the founding member one.
  const prices = subscription.prices;
  const cancelling = !!subscription.cancelAt;
  const adding = count > current;
  const removing = count < current;

  const update = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const updated = await billingSource.updateProperties(count);
      onUpdated(updated);
      setCount(updated.properties);
      setMessage({
        ok: true,
        text: adding
          ? `Plan updated to ${pluralProperties(updated.properties)}.${chargeNow > 0 ? ` ${priceWithGst(chargeNow)} charged.` : ""}`
          : `Your plan drops to ${pluralProperties(updated.properties)} from ${nextBill ?? "your next billing date"}. You keep ${pluralProperties(updated.slots)} until then.`,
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
        {formatPrice(prices.first)} for the first property, then{" "}
        {formatPrice(prices.additional)} for each extra one, per month {gstLabel()}.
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
            {formatPrice(monthlyTotal(count, prices))}
            <span className="text-sm font-sans font-medium text-gray-500"> /month {gstLabel()}</span>
          </p>
          <p className="text-xs text-gray-500 mt-0.5">{priceBreakdownWithGst(count, prices)}</p>
        </div>
      </div>
      <div className="mt-auto pt-5">
        <p className="text-sm text-gray-700 mb-3 flex items-start gap-1.5" aria-live="polite">
          {(adding || removing || cancelling) && <Info size={15} className="shrink-0 mt-0.5" />}
          <span>
            {cancelling
              ? "Your subscription is set to end, so the plan can't be changed. Keep it from the billing portal first."
              : adding
                ? chargeNow > 0
                  ? `Adding ${chargeUnits === 1 ? "a property" : `${chargeUnits} properties`} charges ${priceWithGst(chargeNow)} now. From ${nextBill} your plan will be ${priceBreakdownWithGst(count, prices)} a month.`
                  : `No charge now: you've already paid for ${pluralProperties(subscription.slots)} this period. From ${nextBill} your plan will be ${priceBreakdownWithGst(count, prices)} a month.`
                : removing
                  ? `Your plan drops to ${priceBreakdownWithGst(count, prices)} a month from ${nextBill}. No refunds for the current period.`
                  : "This is your current plan."}
          </span>
        </p>
        <div className="flex justify-end">
          <button onClick={update} disabled={count === current || saving || cancelling} className={primaryButton}>
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
            {adding && chargeNow > 0 ? `Pay ${priceWithGst(chargeNow)} and add` : "Update plan"}
          </button>
        </div>
      </div>
      {message && (
        <p className={`text-sm mt-3 flex items-center gap-1.5 ${message.ok ? "text-emerald-700" : "text-red-700"}`}>
          {message.ok ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />} {message.text}
        </p>
      )}
    </div>
  );
}

const USAGE_ICONS: Record<UsageMetric, typeof Video> = {
  walkthrough: Video,
  ai_enhance: Wand2,
  listing: Sparkles,
  emails: Mail,
};

function UsageCard({ usage }: { usage: AllUsage }) {
  return (
    <div className="glass-card rounded-2xl p-6">
      <h3 className={sectionHeading}>Usage this month</h3>
      <p className="text-gray-500 text-sm mt-0.5 mb-5">
        Shared across all your properties. Resets on {resetLabel()}.
      </p>
      <ul className="space-y-4">
        {USAGE_METRIC_IDS.map((metric) => (
          <UsageRow key={metric} usage={usage[metric]} />
        ))}
      </ul>
    </div>
  );
}

function UsageRow({ usage }: { usage: AllUsage[UsageMetric] }) {
  const { label, noun } = USAGE_METRICS[usage.metric];
  const Icon = USAGE_ICONS[usage.metric];
  const percent = Math.min(100, (usage.used / usage.limit) * 100);
  const full = usage.remaining <= 0;
  return (
    <li>
      <div className="flex items-center gap-3 mb-2">
        <div className="w-9 h-9 rounded-xl bg-gold-600 flex items-center justify-center shrink-0">
          <Icon size={17} className="text-gray-900" />
        </div>
        <p className="flex-1 min-w-0 text-sm font-medium text-gray-900">{label}</p>
        <p className="font-display font-bold text-gray-900 tabular-nums">
          {formatCount(usage.used)} <span className="text-sm font-sans font-medium text-gray-500">of {usage.limit}</span>
        </p>
      </div>
      <div
        className="h-2 rounded-full bg-navy-700 overflow-hidden"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={usage.limit}
        aria-valuenow={usage.used}
        aria-label={`${label} used this month`}
      >
        <div className={`h-full rounded-full ${full ? "bg-red-600" : "bg-gray-900"}`} style={{ width: `${percent}%` }} />
      </div>
      <p className={`text-xs mt-1.5 ${full ? "text-red-700 font-medium" : "text-gray-500"}`}>
        {full
          ? `Limit reached. You can't use more until ${resetLabel()}.`
          : `${noun(usage.remaining)} left`}
      </p>
    </li>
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

// Both buttons open the Stripe Customer Portal on that task.
function AccountCard({ subscription }: { subscription: Subscription }) {
  const [opening, setOpening] = useState<"payment" | "cancel" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ended = subscription.status === "cancelled";
  const cancelling = !!subscription.cancelAt && !ended;

  const open = async (which: "payment" | "cancel", getUrl: () => Promise<string>) => {
    setOpening(which);
    setError(null);
    try {
      window.location.href = await getUrl();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't open the billing portal.");
      setOpening(null);
    }
  };

  return (
    <div className="glass-card rounded-2xl p-6 flex flex-col">
      <h3 className={sectionHeading}>Payment and subscription</h3>
      <p className="text-gray-500 text-sm mt-0.5 mb-5">
        {cancelling
          ? `Your subscription ends on ${formatDate(subscription.cancelAt!)}. You can keep it from the billing portal.`
          : "Update your card, see invoices or cancel your subscription. These open Stripe's secure billing portal."}
      </p>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => open("payment", billingSource.paymentMethodUrl)} disabled={!!opening} className={secondaryButton}>
          {opening === "payment" ? <Loader2 size={16} className="animate-spin" /> : <CreditCard size={16} />} Manage payment
          method
        </button>
        {!ended && (
          <button
            onClick={() => open("cancel", billingSource.cancelUrl)}
            disabled={!!opening}
            className={`${secondaryButton} ${cancelling ? "" : "text-red-700 hover:bg-red-50"}`}
          >
            {opening === "cancel" ? (
              <Loader2 size={16} className="animate-spin" />
            ) : cancelling ? (
              <RotateCcw size={16} />
            ) : (
              <XCircle size={16} />
            )}
            {cancelling ? "Keep my subscription" : "Cancel subscription"}
          </button>
        )}
      </div>
      {error && (
        <p className="text-sm text-red-700 mt-4 flex items-start gap-1.5">
          <AlertCircle size={14} className="shrink-0 mt-0.5" /> {error}
        </p>
      )}
    </div>
  );
}
