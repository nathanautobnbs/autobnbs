import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle } from "lucide-react";
import AnimatedSection from "@/components/ui/AnimatedSection";
import { FromPrice } from "@/components/pricing/FoundingOffer";
import { HOST_TOOLS_PLAN, formatPrice, gstLabel } from "@/lib/billing/plans";
import { includedTools } from "@/lib/billing/includedTools";

// Teaser (main, before the Host Tools launch): the ad link points here.
// The full launch replaces this file with the real sign-up page at the
// same address, /signup, so the ads keep working.
export const metadata: Metadata = {
  title: "Sign Up for Host Tools",
  description:
    "AutoBNBs Host Tools: cleaning, listing, photo and video tools for Airbnb hosts who run their own listings. Sign-ups open Wednesday.",
};

const NOTIFY = "/contact?interest=host-tools";

export default function SignupTeaserPage() {
  return (
    <div className="bg-white">
      <div className="relative pt-32 pb-16 overflow-hidden bg-host">
        <div className="relative max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <AnimatedSection>
            <span className="inline-block text-gray-800 font-display font-semibold text-sm uppercase tracking-widest mb-4">
              AutoBNBs {HOST_TOOLS_PLAN.name}
            </span>
            <h1 className="font-display font-extrabold text-5xl sm:text-6xl text-gray-900 mb-6 tracking-tight">
              Sign-ups open Wednesday
            </h1>
            <p className="text-gray-800 text-lg sm:text-xl leading-relaxed mb-8">
              Every tool for running your own Airbnb, for one flat monthly price. Leave your details and we&apos;ll
              tell you the moment sign-ups open.
            </p>
            <p className="font-display font-extrabold text-3xl text-gray-900 mb-2">
              From <FromPrice />
            </p>
            <p className="text-gray-700 text-sm mb-10">
              {formatPrice(HOST_TOOLS_PLAN.additionalPropertyPrice)} for each extra property. Prices are per month in{" "}
              {HOST_TOOLS_PLAN.currency} {gstLabel()}. Cancel anytime.
            </p>
            <Link
              href={NOTIFY}
              className="inline-flex items-center justify-center gap-2 bg-gray-900 text-white font-display font-bold text-base px-9 py-4 rounded-full shadow-xl shadow-gray-900/20 hover:bg-gray-800 hover:scale-105 transition-all duration-200"
            >
              Get notified
              <ArrowRight size={18} />
            </Link>
          </AnimatedSection>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 pb-24">
        <AnimatedSection delay={100}>
          <div className="glass-card rounded-2xl p-8">
            <span className="inline-block text-gray-500 font-display font-semibold text-xs uppercase tracking-widest mb-5">
              Every tool included
            </span>
            <ul className="space-y-4">
              {includedTools(false).map((t) => (
                <li key={t.name} className="flex items-start gap-3 text-sm">
                  <CheckCircle size={16} className="text-gray-900 shrink-0 mt-0.5" />
                  <span>
                    <span className="font-display font-semibold text-gray-900">
                      {t.name}
                      {t.comingSoon && (
                        <span className="ml-2 rounded-full bg-gray-900 px-2 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wider text-white">
                          Coming soon
                        </span>
                      )}
                    </span>
                    <span className="block text-gray-600">{t.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-center text-sm text-gray-600 mt-8">
              Want the details first?{" "}
              <Link href="/host-tools" className="font-medium text-gray-900 underline underline-offset-4">
                See what Host Tools does
              </Link>
            </p>
          </div>
        </AnimatedSection>
      </div>
    </div>
  );
}
