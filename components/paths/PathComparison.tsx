import Link from "next/link";
import { ArrowRight, MessageCircle } from "lucide-react";
import AnimatedSection from "@/components/ui/AnimatedSection";
import { HOST_TOOLS_PLAN, priceWithGst } from "@/lib/billing/plans";
import PathBadge, { type Path } from "./PathBadge";

const plan = HOST_TOOLS_PLAN;

const rows: { label: string; management: string; hostTools: string }[] = [
  { label: "Best for", management: "New to Airbnb, or want it done for you", hostTools: "Already hosting and happy running it" },
  { label: "Who runs the listing", management: "We do, end to end", hostTools: "You do, with our tools" },
  { label: "Guest messages", management: "We handle every message", hostTools: "AI answers the everyday ones, you handle the rest" },
  { label: "Cleaning", management: "We coordinate the cleaners", hostTools: "You book your own cleaners in one click" },
  { label: "Nightly prices", management: "We set dynamic pricing", hostTools: "You stay in charge of your rates" },
  {
    label: "What it costs",
    management: "15% or 20% of booking revenue",
    hostTools: `Flat ${priceWithGst(plan.firstPropertyPrice)} a month, ${priceWithGst(plan.additionalPropertyPrice)} per extra property`,
  },
  { label: "Upfront fees or lock-in", management: "None", hostTools: "None, cancel anytime" },
  { label: "Getting started", management: "Free property audit", hostTools: "Sign up and add your property" },
];

// "Management vs Host Tools: which is right for me?", with the "Not sure?"
// box under it. Shown on the homepage, /pricing, /services, /host-tools and
// /faq. `id` gives the section an anchor (e.g. /host-tools#compare).
export default function PathComparison({
  id = "compare",
  background = "bg-white",
}: {
  id?: string;
  // Its own background, so the fixed page backdrop never shows through.
  background?: string;
}) {
  return (
    <section id={id} className={`py-24 lg:py-32 scroll-mt-20 ${background}`}>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <AnimatedSection className="text-center max-w-2xl mx-auto mb-12">
          <span className="inline-block text-gray-500 font-display font-semibold text-sm uppercase tracking-widest mb-4">
            Management vs Host Tools
          </span>
          <h2 className="font-display font-extrabold text-4xl sm:text-5xl text-gray-900 tracking-tight">
            Which is right for me?
          </h2>
        </AnimatedSection>

        <AnimatedSection>
          <div className="hidden md:block rounded-2xl bg-white shadow-[0_2px_8px_rgba(255,222,240,0.4),0_8px_32px_rgba(0,0,0,0.05)] border border-pink-100 overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <caption className="sr-only">Management compared with Host Tools</caption>
              <thead>
                <tr>
                  <td className="w-1/4 p-5" />
                  <th scope="col" className="w-[37.5%] p-5 align-bottom bg-gold-600">
                    <PathBadge path="management" on="management" className="mb-2" />
                    <span className="block font-display font-extrabold text-xl text-gray-900">Management</span>
                  </th>
                  <th scope="col" className="w-[37.5%] p-5 align-bottom bg-host border-x-2 border-host">
                    <PathBadge path="host-tools" on="host" className="mb-2" />
                    <span className="block font-display font-extrabold text-xl text-white">Host Tools</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.label} className="border-t border-pink-100">
                    <th scope="row" className="p-5 font-display font-semibold text-gray-900 align-top">
                      {row.label}
                    </th>
                    <td className="p-5 text-gray-700 align-top bg-gold-600/35">{row.management}</td>
                    <td className="p-5 text-gray-900 align-top bg-host-tint border-x-2 border-host">{row.hostTools}</td>
                  </tr>
                ))}
                <tr className="border-t border-pink-100">
                  <td className="p-5" />
                  <td className="p-5 bg-gold-600/35">
                    <Link
                      href="/contact?interest=management"
                      className="inline-flex items-center gap-2 bg-gray-900 text-white font-display font-semibold text-sm px-5 py-2.5 rounded-full hover:bg-gray-800 transition-colors"
                    >
                      See what your property can earn <ArrowRight size={14} />
                    </Link>
                  </td>
                  <td className="p-5 bg-host-tint border-x-2 border-b-2 border-host">
                    <Link
                      href="/host-tools"
                      className="inline-flex items-center gap-2 bg-host text-white font-display font-semibold text-sm px-5 py-2.5 rounded-full hover:bg-host-deep transition-colors"
                    >
                      Explore Host Tools <ArrowRight size={14} />
                    </Link>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Phones: one card per path, so neither column is hidden off-screen. */}
          <div className="md:hidden space-y-4">
            <PathCard path="management" />
            <PathCard path="host-tools" />
          </div>
        </AnimatedSection>

        <NotSureBox />
      </div>
    </section>
  );
}

function PathCard({ path }: { path: Path }) {
  const host = path === "host-tools";
  return (
    <div className={`rounded-2xl overflow-hidden border-2 ${host ? "border-host" : "border-gold-600"}`}>
      <div className={`px-5 py-4 ${host ? "bg-host" : "bg-gold-600"}`}>
        <PathBadge path={path} on={host ? "host" : "management"} className="mb-2" />
        <p className={`font-display font-extrabold text-xl ${host ? "text-white" : "text-gray-900"}`}>
          {host ? "Host Tools" : "Management"}
        </p>
      </div>
      <dl className={`divide-y divide-pink-100 ${host ? "bg-host-tint" : "bg-white"}`}>
        {rows.map((row) => (
          <div key={row.label} className="px-5 py-3">
            <dt className="text-xs font-display font-semibold uppercase tracking-wider text-gray-500">{row.label}</dt>
            <dd className="text-sm text-gray-900 mt-0.5">{host ? row.hostTools : row.management}</dd>
          </div>
        ))}
      </dl>
      <div className={`px-5 py-4 ${host ? "bg-host-tint" : "bg-white"}`}>
        <Link
          href={host ? "/host-tools" : "/contact?interest=management"}
          className={`flex items-center justify-center gap-2 font-display font-semibold text-sm px-5 py-3 rounded-full transition-colors ${
            host ? "bg-host text-white hover:bg-host-deep" : "bg-gray-900 text-white hover:bg-gray-800"
          }`}
        >
          {host ? "Explore Host Tools" : "See what your property can earn"} <ArrowRight size={14} />
        </Link>
      </div>
    </div>
  );
}

// Under every comparison: a free chat to help them choose.
export function NotSureBox() {
  return (
    <AnimatedSection className="mt-6">
      <div className="rounded-2xl border border-pink-200 bg-gradient-to-r from-gold-600 to-host-tint px-6 py-6 sm:px-8 flex flex-col sm:flex-row sm:items-center gap-5">
        <span className="w-12 h-12 rounded-2xl bg-white flex items-center justify-center shrink-0 shadow-sm">
          <MessageCircle size={22} className="text-host" />
        </span>
        <div className="flex-1">
          <p className="font-display font-bold text-lg text-gray-900">Not sure which is right for you?</p>
          <p className="text-gray-700 text-sm mt-0.5">Book a free 15-minute chat and we&apos;ll help you choose.</p>
        </div>
        <Link
          href="/contact?interest=unsure"
          className="shrink-0 inline-flex items-center justify-center gap-2 bg-gray-900 text-white font-display font-semibold text-sm px-6 py-3 rounded-full hover:bg-gray-800 transition-colors"
        >
          Book a free chat
          <ArrowRight size={16} />
        </Link>
      </div>
    </AnimatedSection>
  );
}
