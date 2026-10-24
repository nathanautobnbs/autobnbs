"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import {
  FOUNDING_OFFER,
  FOUNDING_PRICES,
  HOST_TOOLS_PLAN,
  LIST_PRICES,
  foundingOfferEndsAt,
  formatOfferEnd,
  formatPrice,
  gstLabel,
  type PlanPrices,
} from "@/lib/billing/plans";

// The founding member offer, ticking down to FOUNDING_OFFER_ENDS_AT. Works
// it out in the browser after the page loads (the pages using it can be
// served from a cache built earlier), and turns itself off at the end.
// The checkout route checks the time again before applying the coupon.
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

// The normal price, struck through next to the founding member one.
export function StruckPrice({ amount, className = "" }: { amount: number; className?: string }) {
  return (
    <s className={`text-gray-400 font-semibold tabular-nums ${className}`}>
      <span className="sr-only">Normally </span>
      {formatPrice(amount)}
    </s>
  );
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
            {FOUNDING_OFFER.name} week: {FOUNDING_OFFER.percentOffFirstProperty}% off for life.{" "}
            {formatPrice(FOUNDING_PRICES.first)}/month instead of{" "}
            <s className="text-white/60">{formatPrice(LIST_PRICES.first)}</s>. Ends {formatOfferEnd(endsAt)}.
          </p>
          <p className="text-white/60 text-xs mt-1">
            Applies to your first property for as long as you stay subscribed. Extra properties are{" "}
            {formatPrice(HOST_TOOLS_PLAN.additionalPropertyPrice)} each. Prices {gstLabel()}.
          </p>
        </div>
      </div>
      <p className="font-display font-bold tabular-nums text-lg" aria-label="Time left">
        {countdown(msLeft)}
      </p>
    </div>
  );
}
