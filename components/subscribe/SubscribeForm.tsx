"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle, Info, Lock } from "lucide-react";
import AccountMenu from "@/components/dashboard/AccountMenu";
import { labelClass, spinner, submitClass } from "@/components/auth/styles";
import PropertyStepper from "@/components/pricing/PropertyStepper";
import {
  FoundingOfferBanner,
  FoundingPriceNote,
  SaleBadge,
  StandardPrice,
  useFoundingOffer,
} from "@/components/pricing/FoundingOffer";
import {
  FOUNDING_OFFER_TAGLINE,
  HOST_TOOLS_PLAN,
  formatPrice,
  gstLabel,
  monthlyTotal,
  priceBreakdownWithGst,
} from "@/lib/billing/plans";
import { includedTools } from "@/lib/billing/includedTools";
import { startCheckout } from "@/lib/billing/source";

// While Stripe's webhook catches up after a payment, the page reloads a
// few times; the server sends the host on to the dashboard once it lands.
const PENDING_RELOADS = 5;
const PENDING_KEY = "autobnbs:subscribe:pendingReloads";

export default function SubscribeForm({
  initialProperties,
  minProperties,
  checkout,
  email,
  guestRepliesLive = true,
}: {
  // False while AI Guest Replies is "Coming soon" (lib/guest-replies/availability.ts).
  guestRepliesLive?: boolean;
  initialProperties: number;
  // At least the number of properties already saved.
  minProperties: number;
  checkout: "cancelled" | "pending" | null;
  email: string | null;
}) {
  const [properties, setProperties] = useState(initialProperties);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [gaveUp, setGaveUp] = useState(false);
  const tooFew = properties < minProperties;
  // While the founding member offer runs, checkout adds the coupon, so the price
  // shown here is the discounted one.
  const { active: founding, prices } = useFoundingOffer();

  useEffect(() => {
    if (checkout !== "pending") {
      try {
        window.sessionStorage.removeItem(PENDING_KEY);
      } catch {
        // Storage blocked.
      }
      return;
    }
    let reloads = 0;
    try {
      reloads = Number(window.sessionStorage.getItem(PENDING_KEY)) || 0;
    } catch {
      // Storage blocked: reload without counting.
    }
    if (reloads >= PENDING_RELOADS) {
      setGaveUp(true);
      return;
    }
    const timer = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem(PENDING_KEY, String(reloads + 1));
      } catch {
        // Storage blocked.
      }
      window.location.reload();
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [checkout]);

  const pay = async () => {
    if (tooFew) return;
    setLoading(true);
    setError("");
    try {
      window.location.assign(await startCheckout(properties));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't start checkout. Please try again.");
      setLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      <FoundingOfferBanner className="lg:col-span-5" />
      <div className="glass-card rounded-2xl p-8 lg:p-10 lg:col-span-3">
        <div className="flex items-start justify-between gap-4 flex-wrap mb-6">
          <h2 className="font-display font-bold text-gray-900 text-2xl">How many properties?</h2>
          <AccountMenu />
        </div>

        {checkout === "pending" && (
          <p role="status" className="mb-6 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700 flex items-start gap-2">
            {gaveUp ? <Info size={16} className="shrink-0 mt-0.5" /> : <span className={`${spinner} shrink-0 mt-0.5`} />}
            {gaveUp
              ? "Your payment is still being confirmed. If you were charged, reload this page in a minute. Otherwise you can try again below."
              : "Confirming your payment with Stripe…"}
          </p>
        )}
        {checkout === "cancelled" && (
          <p role="status" className="mb-6 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700 flex items-start gap-2">
            <Info size={16} className="shrink-0 mt-0.5" /> Checkout was cancelled, so you haven&apos;t been charged.
          </p>
        )}

        <label htmlFor="properties" className={labelClass}>
          Properties on your plan
        </label>
        <div className="flex flex-wrap items-center justify-between gap-4 mb-2">
          <PropertyStepper
            id="properties"
            value={properties}
            onChange={(n) => {
              setProperties(n);
              setError("");
            }}
          />
          <p className="flex items-baseline gap-1.5 flex-wrap justify-end" aria-live="polite">
            {founding && <StandardPrice amount={monthlyTotal(properties)} className="text-xl" />}
            <span
              className={`font-display font-extrabold text-3xl tabular-nums ${founding ? "text-red-600" : "text-gray-900"}`}
            >
              {formatPrice(monthlyTotal(properties, prices))}
            </span>
            <span className="text-sm font-medium text-gray-500">
              {HOST_TOOLS_PLAN.currency} /month {gstLabel()}
            </span>
            {founding && <SaleBadge properties={properties} />}
          </p>
        </div>
        <FoundingPriceNote className="mb-2 sm:text-right" />
        <p className={`text-xs mb-8 ${tooFew ? "text-red-600" : "text-gray-400"}`}>
          {tooFew
            ? `You already have ${minProperties} properties saved, so your plan needs to cover at least ${minProperties}.`
            : `${priceBreakdownWithGst(properties, prices)} a month${founding ? `, with ${FOUNDING_OFFER_TAGLINE}` : ""}. You can add or remove properties anytime.`}
        </p>

        {error && (
          <p className="mb-4 text-sm text-red-500 text-center" role="alert">
            {error}
          </p>
        )}

        <button type="button" onClick={pay} disabled={loading || tooFew} className={submitClass}>
          {loading ? (
            <>
              <span className={spinner} />
              Opening secure checkout…
            </>
          ) : (
            <>
              Continue to payment <ArrowRight size={16} />
            </>
          )}
        </button>
        <p className="text-gray-400 text-xs text-center mt-4 flex items-center justify-center gap-1.5">
          <Lock size={12} /> Payments are handled by Stripe.{email ? ` Receipts go to ${email}.` : ""}
        </p>
        <p className="text-gray-400 text-xs text-center mt-2 leading-relaxed">
          By continuing, you agree to our{" "}
          <Link href="/terms" target="_blank" className="underline hover:text-gray-600">
            Terms of Service
          </Link>
          ,{" "}
          <Link href="/privacy" target="_blank" className="underline hover:text-gray-600">
            Privacy Policy
          </Link>{" "}
          and{" "}
          <Link href="/refunds" target="_blank" className="underline hover:text-gray-600">
            Cancellation &amp; Refund Policy
          </Link>
          .
        </p>
      </div>

      <aside className="lg:col-span-2">
        <div className="relative rounded-2xl p-8 bg-white border-2 border-gray-900 shadow-lg shadow-gray-900/10 lg:sticky lg:top-28">
          <span className="inline-block text-gray-500 font-display font-semibold text-xs uppercase tracking-widest mb-3">
            {HOST_TOOLS_PLAN.name} plan
          </span>
          <p className="text-gray-700 text-sm mb-6">
            {formatPrice(prices.first)} a month for your first property, then{" "}
            {formatPrice(HOST_TOOLS_PLAN.additionalPropertyPrice)} for each extra one, {gstLabel()}. Billed monthly
            in {HOST_TOOLS_PLAN.currency}; cancel anytime.
          </p>          <ul className="space-y-3 pt-5 border-t border-gray-900/10">
            {includedTools(guestRepliesLive).map((t) => (
              <li key={t.name} className="flex items-start gap-3 text-sm">
                <CheckCircle size={16} className="text-gray-900 shrink-0 mt-0.5" />
                <span>
                  <span className="font-medium text-gray-900">
                    {t.name}
                    {t.comingSoon && (
                      <span className="ml-2 rounded-full bg-gray-900 px-2 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wider text-white">
                        Coming soon
                      </span>
                    )}
                  </span>
                  <span className="block text-gray-500 text-xs">{t.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
