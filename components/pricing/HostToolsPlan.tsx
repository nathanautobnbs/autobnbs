"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle } from "lucide-react";
import AnimatedSection from "@/components/ui/AnimatedSection";
import PathBadge from "@/components/paths/PathBadge";
import PropertyStepper from "@/components/pricing/PropertyStepper";
import {
  FOUNDING_OFFER_TAGLINE,
  HOST_TOOLS_PLAN,
  formatPrice,
  gstLabel,
  monthlyTotal,
  priceBreakdown,
} from "@/lib/billing/plans";
import { includedTools } from "@/lib/billing/includedTools";
import { FoundingOfferBanner, FoundingPriceNote, SaleBadge, StandardPrice, useFoundingOffer } from "./FoundingOffer";

// The self-managed plan: hosts run their own listings with our tools.
// /pricing and /host-tools word the heading for their own page.
export default function HostToolsPlan({
  eyebrow = HOST_TOOLS_PLAN.name,
  title = "Rather manage it yourself?",
  intro = "Run your own listings with the AutoBNBs host tools, for a flat monthly fee.",
  onHost = false,
  badge = false,
  showEyebrow = false,
  guestRepliesLive = true,
}: {
  // False while AI Guest Replies is "Coming soon" (lib/guest-replies/availability.ts).
  guestRepliesLive?: boolean;
  eyebrow?: string;
  title?: string;
  intro?: string;
  // On the Host Tools colour (bg-host): the badge switches to suit it.
  onHost?: boolean;
  // The "Already hosting" path badge in place of the eyebrow.
  badge?: boolean;
  // With the badge: show the eyebrow under it as well.
  showEyebrow?: boolean;
}) {
  const [properties, setProperties] = useState(1);
  // During the founding member week: the founding member price.
  const { active: founding, prices } = useFoundingOffer();

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <AnimatedSection>
        <div className="text-center mb-12">
          {badge && <PathBadge path="host-tools" on={onHost ? "host" : "white"} className="mb-4" />}
          {(!badge || showEyebrow) && (
            <span className={`block font-display font-semibold text-sm uppercase tracking-widest mb-4 ${onHost ? "text-gray-700" : "text-gray-500"}`}>
              {eyebrow}
            </span>
          )}
          <h2 className="font-display font-extrabold text-4xl sm:text-5xl mb-4 tracking-tight text-gray-900">
            {title}
          </h2>
          <p className={`text-lg max-w-2xl mx-auto leading-relaxed ${onHost ? "text-gray-700" : "text-gray-600"}`}>
            {intro}
          </p>
        </div>
      </AnimatedSection>

      <FoundingOfferBanner className="mb-6" />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <AnimatedSection delay={80}>
          <div className="relative rounded-2xl p-8 h-full flex flex-col bg-white border-2 border-host-deep shadow-lg shadow-gray-900/10">
            <label htmlFor="host-tools-properties" className="text-gray-500 font-display font-semibold text-xs uppercase tracking-widest mb-3">
              How many properties?
            </label>
            <PropertyStepper id="host-tools-properties" value={properties} onChange={setProperties} />

            <div className="mt-8 mb-2 flex items-baseline gap-1.5 flex-wrap" aria-live="polite">
              {founding && <StandardPrice amount={monthlyTotal(properties)} className="text-2xl" />}
              <span
                className={`font-display font-extrabold text-5xl tabular-nums ${founding ? "text-red-600" : "text-gray-900"}`}
              >
                {formatPrice(monthlyTotal(properties, prices))}
              </span>
              <span className="text-gray-500 text-sm font-medium">
                {HOST_TOOLS_PLAN.currency} /month {gstLabel()}
              </span>
              {founding && <SaleBadge properties={properties} />}
            </div>
            <FoundingPriceNote className="mb-2" />
            <p className="text-gray-500 text-sm mb-6">{priceBreakdown(properties, prices)}</p>

            <div className="flex-1 rounded-xl bg-host/40 border border-host-deep px-5 py-4 text-sm text-gray-900 leading-relaxed mb-8">
              {formatPrice(prices.first)} for your first property
              {founding && ` (${FOUNDING_OFFER_TAGLINE})`}, then{" "}
              {formatPrice(HOST_TOOLS_PLAN.additionalPropertyPrice)} for each extra property. Prices are per month in{" "}
              {HOST_TOOLS_PLAN.currency} {gstLabel()}.
            </div>

            <div>
              <Link
                href="/contact?interest=host-tools"
                className="flex items-center justify-center gap-2 bg-gray-900 text-white font-display font-semibold text-sm px-6 py-3 rounded-full shadow-md hover:bg-gray-800 hover:scale-105 transition-all duration-200 mb-3"
              >
                Opening Wednesday: get notified <ArrowRight size={16} />
              </Link>
              <p className="text-center text-gray-400 text-xs">Change your number of properties anytime</p>
            </div>
          </div>
        </AnimatedSection>

        <AnimatedSection delay={160}>
          <div className="glass-card rounded-2xl p-8 h-full flex flex-col">
            <span className="inline-block text-gray-500 font-display font-semibold text-xs uppercase tracking-widest mb-5">
              Every tool included
            </span>
            <ul className="flex-1 space-y-4">
              {includedTools(guestRepliesLive).map((t) => (
                <li key={t.name} className="flex items-start gap-3 text-sm">
                  <CheckCircle size={16} className="text-gray-900 shrink-0 mt-0.5" />
                  <span>
                    <span className="block font-display font-semibold text-gray-900">
                      {t.name}
                      {t.comingSoon && (
                        <span className="ml-2 rounded-full bg-gray-900 px-2 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wider text-white">
                          Coming soon
                        </span>
                      )}
                    </span>
                    <span className="text-gray-600">{t.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-gray-400 text-xs mt-6">
              Walkthrough videos are {HOST_TOOLS_PLAN.walkthroughVideosPerMonth} per account each month, shared across
              all your properties.
            </p>
          </div>
        </AnimatedSection>
      </div>
    </div>
  );
}
