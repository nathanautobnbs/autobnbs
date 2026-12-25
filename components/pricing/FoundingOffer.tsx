"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import {
  FOUNDING_OFFER,
  FOUNDING_OFFER_TAGLINE,
  FOUNDING_PRICES,
  HOST_TOOLS_PLAN,
  LIST_PRICES,
  foundingOfferEndsAt,
  formatOfferEnd,
  formatPrice,
  formatStandardPriceStart,
  gstLabel,
  type PlanPrices,
} from "@/lib/billing/plans";

// The founding member offer, ticking down to FOUNDING_OFFER_ENDS_AT. Works
// it out in the browser after the page loads (the pages using it can be
// served from a cache built earlier), and turns itself off at the end.
// The checkout route checks the time again before applying the coupon.
//
// While it runs, prices show the standard price struck through, with a
// label saying it's the price from the end date (see foundingPriceText).
export function useFoundingOffer(): {
  active: boolean;
  msLeft: number;
  endsAt: number | null;
  // What a new sign-up pays right now.
  prices: PlanPrices;
} {
  const endsAt = foundingOfferEndsAt();
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (endsAt === null) return;
    setNow(Date.now());
    const timer = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= endsAt) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [endsAt]);

  const msLeft = endsAt !== null && now !== null ? Math.max(0, endsAt - now) : 0;
  const active = msLeft > 0;
  return { active, msLeft, endsAt, prices: active ? FOUNDING_PRICES : LIST_PRICES };
}

// "Standard price $170/month + GST from Monday, 2 November. Founding
// members lock in $119 for life (first property)."
export function foundingPriceText(endsAt: number): string {
  return (
    `Standard price ${formatPrice(LIST_PRICES.first)}/month ${gstLabel()} from ${formatStandardPriceStart(endsAt)}. ` +
    `${FOUNDING_OFFER.name}s lock in ${formatPrice(FOUNDING_PRICES.first)} for life (first property).`
  );
}

// During the offer: the standard price struck through in grey, before the
// founding member price (shown in red by the caller).
export function StandardPrice({ amount, className = "" }: { amount: number; className?: string }) {
  return (
    <s className={`font-display font-bold text-gray-400 tabular-nums ${className}`}>
      <span className="sr-only">Standard price </span>
      {formatPrice(amount)}
    </s>
  );
}

// "30% OFF". The discount is on the first property only, so with more
// properties the badge says so rather than overstate it.
export function SaleBadge({ properties }: { properties: number }) {
  return (
    <span className="self-center inline-block rounded-full bg-red-600 px-2 py-0.5 font-display text-[11px] font-bold uppercase tracking-wide text-white">
      {FOUNDING_OFFER.percentOffFirstProperty}% off{properties > 1 ? " first property" : ""}
    </span>
  );
}

// The line under a price while the founding member offer runs.
export function FoundingPriceNote({ className = "" }: { className?: string }) {
  const { active, endsAt } = useFoundingOffer();
  if (!active || endsAt === null) return null;
  return <p className={`text-xs text-gray-600 leading-relaxed ${className}`}>{foundingPriceText(endsAt)}</p>;
}

const pad = (n: number) => String(n).padStart(2, "0");

function countdown(ms: number): string {
  const s = Math.floor(ms / 1000);
  const days = Math.floor(s / 86400);
  const time = `${pad(Math.floor((s % 86400) / 3600))}h ${pad(Math.floor((s % 3600) / 60))}m ${pad(s % 60)}s`;
  return days > 0 ? `${days}d ${time}` : time;
}

export function FoundingOfferBanner({ className = "" }: { className?: string }) {
  const { active, msLeft, endsAt } = useFoundingOffer();
  if (!active || endsAt === null) return null;

  return (
    <div
      role="region"
      aria-label={`${FOUNDING_OFFER.name} offer`}
      className={`rounded-2xl bg-gray-900 text-white px-5 py-4 sm:px-6 flex flex-wrap items-center gap-x-6 gap-y-3 ${className}`}
    >
      <div className="flex items-start gap-3 flex-1 min-w-[16rem]">
        <Sparkles size={20} className="shrink-0 mt-0.5 text-gold-500" />
        <div>
          <p className="font-display font-bold text-base leading-snug">
            {FOUNDING_OFFER.name} offer: {FOUNDING_OFFER_TAGLINE}. Ends {formatOfferEnd(endsAt)}.
          </p>
          <p className="text-sm text-white/80 mt-1">{foundingPriceText(endsAt)}</p>
          <p className="text-white/60 text-xs mt-1">
            Lasts while your subscription stays active. Extra properties are{" "}
            {formatPrice(HOST_TOOLS_PLAN.additionalPropertyPrice)}/month {gstLabel()} each.
          </p>
        </div>
      </div>
      <p className="font-display font-bold tabular-nums text-lg" aria-label="Time left">
        {countdown(msLeft)}
      </p>
    </div>
  );
}

// "$170/month + GST" for the first property: what a new sign-up pays now,
// so the founding member price while that offer runs.
export function FromPrice() {
  const { prices } = useFoundingOffer();
  return (
    <>
      {formatPrice(prices.first)}/month {gstLabel()}
    </>
  );
}
