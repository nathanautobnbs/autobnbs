import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import PricingCards from "@/components/pricing/PricingCards";
import HostToolsPlan from "@/components/pricing/HostToolsPlan";
import { FromPrice } from "@/components/pricing/FoundingOffer";
import { guestRepliesAvailable } from "@/lib/guest-replies/availability";
import PathBadge, { type Path } from "@/components/paths/PathBadge";
import PathComparison from "@/components/paths/PathComparison";
import { HOST_TOOLS_PLAN, priceWithGst } from "@/lib/billing/plans";

export const metadata: Metadata = {
  title: "Pricing: Airbnb Management & Host Tools",
  description: `Two ways to work with AutoBNBs. Management: we run your Airbnb for 15% or 20% of earnings, no upfront fees. Host Tools: run it yourself with our tools from ${priceWithGst(HOST_TOOLS_PLAN.firstPropertyPrice)} a month.`,
  alternates: {
    canonical: 'https://www.autobnbs.com/pricing',
  },
};

// The Host Tools price is the founding member price while that offer runs
// (worked out in the browser, so a cached page still switches on time).
const paths: { href: string; path: Path; name: string; price: ReactNode }[] = [
  { href: "#management", path: "management", name: "Management plans", price: "15% or 20% of earnings" },
  { href: "#host-tools", path: "host-tools", name: "Host Tools", price: <>From <FromPrice /></> },
];

// Re-rendered every 10 minutes, so AI Guest Replies' "Coming soon" state
// follows the Hospitable API (lib/guest-replies/availability.ts).
export const revalidate = 600;

export default async function PricingPage() {
  const guestRepliesLive = await guestRepliesAvailable();
  return (
    <>
      {/* Page hero */}
      <section className="pt-36 pb-16 bg-white text-center px-4 sm:px-6 lg:px-8">
        <span className="inline-block text-gray-600 font-display font-semibold text-sm uppercase tracking-widest mb-4">
          Pricing
        </span>
        <h1 className="font-display font-extrabold text-5xl sm:text-6xl text-gray-900 mb-5 tracking-tight">
          Two Ways to Work With Us
        </h1>
        <p className="text-gray-600 text-lg max-w-2xl mx-auto leading-relaxed mb-10">
          Hand your property over to us, or keep running it yourself with our tools. No hidden fees, no contracts.
        </p>
        <nav aria-label="Pricing sections" className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl mx-auto text-left">
          {paths.map((p) => (
            <Link
              key={p.href}
              href={p.href}
              className={`group rounded-2xl px-6 py-5 shadow-sm hover:shadow-lg transition-shadow flex items-center justify-between gap-4 ${
                p.path === "host-tools" ? "bg-host text-gray-900" : "bg-gold-600 text-gray-900"
              }`}
            >
              <span>
                <PathBadge path={p.path} on={p.path === "host-tools" ? "host" : "management"} className="mb-2" />
                <span className="block font-display font-bold text-lg">{p.name}</span>
                <span className="block text-sm text-gray-700">{p.price}</span>
              </span>
              <ArrowRight size={18} className="shrink-0 group-hover:translate-x-1 transition-transform" />
            </Link>
          ))}
        </nav>
      </section>

      {/* Management */}
      <section id="management" className="py-20 bg-gold-600 scroll-mt-24">
        <SectionHeading
          path="management"
          title="Management plans"
          who="For new hosts, or anyone who wants it done for them: we set up and run your Airbnb end to end, on commission."
        />
        <PricingCards />
      </section>

      {/* Host Tools */}
      <section id="host-tools" className="py-20 bg-host scroll-mt-24">
        <HostToolsPlan
          onHost
          badge
          guestRepliesLive={guestRepliesLive}
          title="Host Tools"
          intro="For hosts already doing well who want to keep control: our tools take the busywork, for a flat monthly fee."
        />
      </section>

      <PathComparison />
    </>
  );
}

function SectionHeading({ path, title, who }: { path: Path; title: string; who: string }) {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center mb-12">
      <PathBadge path={path} on="management" className="mb-4" />
      <h2 className="font-display font-extrabold text-4xl sm:text-5xl text-gray-900 mb-4 tracking-tight">{title}</h2>
      <p className="text-gray-700 text-lg max-w-2xl mx-auto leading-relaxed">{who}</p>
    </div>
  );
}
