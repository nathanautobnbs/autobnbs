import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import AnimatedSection from "@/components/ui/AnimatedSection";
import PathBadge from "@/components/paths/PathBadge";
import { MARKETING_TOOLS, marketingTools } from "@/components/host-tools/tools";
import { ExampleTag } from "@/components/host-tools/ToolScreenshot";
import { PayoffBadges, PayoffLine } from "@/components/host-tools/Payoff";
import { HOST_TOOLS_PLAN } from "@/lib/billing/plans";

// The Host Tools version of ServicesOverview: same layout, Host Tools pink.

const ORDER = ["AI Guest Replies", "Cleaning Scheduler", "Listing Optimiser", "Image Refinery", "Walkthrough Builder", "Event Finder"];
const rank = (name: string) => (ORDER.indexOf(name) === -1 ? ORDER.length : ORDER.indexOf(name));
const sorted = (live: boolean) => [...marketingTools(live)].sort((a, b) => rank(a.name) - rank(b.name));

// Facts about the plan only: no ratings or results until we have them.
const stats = (live: boolean) => [
  live ? { value: "AI", label: "Drafted Guest Replies", highlight: false } : { value: "AI", label: "Listing, Photos and Video", highlight: false },
  { value: String(MARKETING_TOOLS.length), label: "Tools in One Place", highlight: false },
  { value: String(HOST_TOOLS_PLAN.walkthroughVideosPerMonth), label: "AI Walkthrough Videos a Month", highlight: false },
  { value: "$0", label: "Setup Fees · Cancel Anytime", highlight: true },
];

export default function HostToolsOverview({ guestRepliesLive }: { guestRepliesLive: boolean }) {
  const tools = sorted(guestRepliesLive);
  return (
    <section className="py-24 lg:py-32 bg-host">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <AnimatedSection className="text-center mb-16">
          <PathBadge path="host-tools" on="host" className="mb-5" />
          <span className="block text-gray-700 font-display font-semibold text-sm uppercase tracking-widest mb-4">
            Host Tools
          </span>
          <h2 className="font-display font-extrabold text-4xl sm:text-5xl text-gray-900 mb-5 tracking-tight">
            Your Airbnb. On Autopilot.
          </h2>
          <p className="text-gray-700 text-lg max-w-2xl mx-auto leading-relaxed">
            Already hosting and doing well? Keep full control and hand the repetitive jobs to AI. Less time on admin,
            more time for the moments that matter.
          </p>
        </AnimatedSection>

        {/* Host Tools at a glance */}
        <AnimatedSection className="mb-14">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 max-w-4xl mx-auto">
            {stats(guestRepliesLive).map((stat) => (
              <div
                key={stat.label}
                className={`rounded-2xl px-5 py-4 text-center ${stat.highlight ? "bg-gray-900 text-white" : "bg-white"}`}
              >
                <div className="font-display font-extrabold text-3xl">{stat.value}</div>
                <div className={`text-sm mt-1 ${stat.highlight ? "text-white/75" : "text-gray-600"}`}>{stat.label}</div>
              </div>
            ))}
          </div>
        </AnimatedSection>

        {/* Cards grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-12">
          {tools.map((tool, i) => {
            const Icon = tool.icon;
            return (
              <AnimatedSection key={tool.name} delay={i * 80}>
                <div className="glass-card rounded-2xl overflow-hidden h-full flex flex-col hover:border-gold-500/25 hover:bg-navy-700/40 transition-all duration-300 group">
                  {/* A peek at the tool itself; hovering zooms in on it. */}
                  <div className="relative aspect-[16/10] overflow-hidden bg-white border-b border-gray-900/5">
                    <Image
                      src={tool.screenshot.src}
                      width={tool.screenshot.width}
                      height={tool.screenshot.height}
                      alt={tool.screenshot.alt}
                      sizes="(min-width: 1280px) 400px, (min-width: 1024px) 31vw, (min-width: 768px) 46vw, 100vw"
                      className="absolute inset-0 w-full h-full object-cover object-left-top origin-top-left transition-transform duration-700 ease-out group-hover:scale-[1.08]"
                    />
                    <ExampleTag className="absolute bottom-3 right-3" />
                  </div>
                  <div className="p-7 flex-1 flex flex-col">
                    <div className="flex items-start justify-between gap-3 mb-5">
                      <div className="w-12 h-12 rounded-xl bg-gold-500/10 border border-gold-500/20 flex items-center justify-center group-hover:bg-gold-500/15 transition-colors">
                        <Icon size={22} className="text-gray-600" />
                      </div>
                      <span className="flex flex-wrap justify-end gap-1.5">
                        <PayoffBadges tags={tool.payoff.tags} />
                        {tool.comingSoon && (
                          <span className="text-[10px] font-display font-bold uppercase tracking-wider rounded-full bg-gray-900 px-2.5 py-1 text-white">
                            Coming soon
                          </span>
                        )}
                      </span>
                    </div>
                    <h3 className="font-display font-bold text-gray-900 text-lg mb-3 leading-snug">{tool.name}</h3>
                    <p className="text-gray-500 text-sm leading-relaxed mb-5">{tool.benefit}</p>
                    <PayoffLine tool={tool} className="mt-auto" />
                  </div>
                </div>
              </AnimatedSection>
            );
          })}
        </div>

        {/* CTA */}
        <AnimatedSection className="text-center">
          <Link
            href="/host-tools#tools"
            className="inline-flex items-center gap-2 bg-gray-900 text-white px-6 py-3 rounded-full hover:bg-gray-800 font-display font-semibold text-base transition-colors group"
          >
            See every tool in detail
            <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
          </Link>
        </AnimatedSection>
      </div>
    </section>
  );
}
