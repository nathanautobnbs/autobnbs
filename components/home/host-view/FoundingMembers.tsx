"use client";

import Link from "next/link";
import { ArrowRight, Hand, KeyRound, CalendarCheck } from "lucide-react";
import AnimatedSection from "@/components/ui/AnimatedSection";
import { useFoundingOffer } from "@/components/pricing/FoundingOffer";
import { FOUNDING_OFFER, FOUNDING_OFFER_TAGLINE, formatOfferEnd } from "@/lib/billing/plans";

// Where the Management view has owner stories. Host Tools has no customers
// yet, so no reviews or results here: what joining means, plainly.

const promises = [
  {
    icon: KeyRound,
    title: "Your login stays yours",
    body: "Host Tools never asks for your Airbnb password. Your calendar syncs through its private link, and AI replies work through a co-host invite (autobnbshosttools@gmail.com) you can remove anytime.",
  },
  {
    icon: Hand,
    title: "You stay in control",
    body: "We never change your listing, prices or calendar. The AI drafts guest replies for you to check, with automatic sending coming soon.",
  },
  {
    icon: CalendarCheck,
    title: "No setup fees, no contract",
    body: "One flat monthly plan with every tool included. Add or remove properties as you go, and cancel anytime.",
  },
];

// While AI Guest Replies is "Coming soon" there's no co-host to mention.
const noGuestReplies: Record<string, string> = {
  "Your login stays yours":
    "Host Tools never asks for your Airbnb password. Your calendar syncs through its private link.",
  "You stay in control": "We never change your listing, prices or calendar. You choose what to copy across.",
};

export default function FoundingMembers({ guestRepliesLive }: { guestRepliesLive: boolean }) {
  const shown = guestRepliesLive ? promises : promises.map((p) => ({ ...p, body: noGuestReplies[p.title] ?? p.body }));
  const { active, endsAt } = useFoundingOffer();

  return (
    <section className="py-24 lg:py-32 bg-navy-900">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <AnimatedSection className="text-center mb-16">
          <span className="inline-block text-gray-600 font-display font-semibold text-sm uppercase tracking-widest mb-4">
            Founding Members
          </span>
          <h2 className="font-display font-extrabold text-4xl sm:text-5xl text-gray-900 mb-5 tracking-tight">
            Be One of Our First Hosts.
          </h2>
          <p className="text-gray-500 text-lg max-w-xl mx-auto leading-relaxed">
            {active && endsAt !== null
              ? `Join before ${formatOfferEnd(endsAt)} to become a ${FOUNDING_OFFER.name.toLowerCase()} and get ${FOUNDING_OFFER_TAGLINE}.`
              : "Join the hosts getting their time back."}
          </p>
        </AnimatedSection>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-12">
          {shown.map((p, i) => {
            const Icon = p.icon;
            return (
              <AnimatedSection key={p.title} delay={i * 100}>
                <div className="glass-card rounded-2xl p-7 h-full">
                  <div className="w-12 h-12 rounded-xl bg-host/40 border border-host-deep/50 flex items-center justify-center mb-5">
                    <Icon size={22} className="text-gray-700" />
                  </div>
                  <h3 className="font-display font-bold text-gray-900 text-lg mb-3 leading-snug">{p.title}</h3>
                  <p className="text-gray-600 text-sm leading-relaxed">{p.body}</p>
                </div>
              </AnimatedSection>
            );
          })}
        </div>

        <AnimatedSection className="text-center">
          <Link
            href="/signup"
            className="inline-flex items-center gap-2 bg-gray-900 text-white px-8 py-3.5 rounded-full hover:bg-gray-800 hover:scale-105 font-display font-bold text-base transition-all duration-200 group"
          >
            Get Started
            <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
          </Link>
        </AnimatedSection>
      </div>
    </section>
  );
}
