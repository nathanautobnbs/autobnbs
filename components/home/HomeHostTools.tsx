import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import AnimatedSection from "@/components/ui/AnimatedSection";
import { MARKETING_TOOLS } from "@/components/host-tools/tools";
import { FromPrice } from "@/components/pricing/FoundingOffer";
import PathBadge from "@/components/paths/PathBadge";

const promises = [
  "Your Airbnb login stays yours",
  "We never touch your listing, prices or calendar",
  "Monthly plan, cancel anytime",
];

// The second path on the homepage: hosts who already run their own listing.
export default function HomeHostTools() {
  return (
    <section id="host-tools" className="py-24 lg:py-32 bg-host text-gray-900 scroll-mt-20 relative overflow-hidden">
      <div className="absolute -top-32 -right-32 w-[28rem] h-[28rem] rounded-full bg-white/40 blur-[120px] pointer-events-none" />
      <div className="absolute -bottom-40 -left-32 w-[28rem] h-[28rem] rounded-full bg-host-deep/50 blur-[100px] pointer-events-none" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-[5fr_7fr] gap-12 lg:gap-16 items-start">
        <AnimatedSection>
          <PathBadge path="host-tools" on="host" className="mb-5" />
          <span className="block text-gray-700 font-display font-semibold text-sm uppercase tracking-widest mb-4">
            Host Tools
          </span>
          <h2 className="font-display font-extrabold text-4xl sm:text-5xl tracking-tight leading-[1.08] mb-6">
            You run it.
            <br />
            We take the busywork.
          </h2>
          <p className="text-gray-700 text-lg leading-relaxed mb-8">
            If it ain&apos;t broke, don&apos;t fix it. Just make it easier. Host Tools books your cleaners, answers
            everyday guest questions and upgrades your listing, while you keep full control. Get your time back for
            the moments that matter.
          </p>

          <ul className="space-y-3 mb-10">
            {promises.map((p) => (
              <li key={p} className="flex items-center gap-3 text-sm sm:text-base">
                <ShieldCheck size={18} className="text-gray-900 shrink-0" />
                {p}
              </li>
            ))}
          </ul>

          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <Link
              href="/host-tools"
              className="shrink-0 whitespace-nowrap inline-flex items-center justify-center gap-2 bg-gray-900 text-white font-display font-bold text-base px-8 py-4 rounded-full hover:bg-gray-800 hover:scale-105 transition-all duration-200"
            >
              Explore Host Tools
              <ArrowRight size={18} />
            </Link>
            <span className="text-gray-700 text-sm">
              From <FromPrice />, every tool included
            </span>
          </div>
        </AnimatedSection>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {MARKETING_TOOLS.map((tool, i) => {
            const Icon = tool.icon;
            return (
              <AnimatedSection key={tool.name} delay={i * 70}>
                <div className="h-full rounded-2xl border border-host-deep bg-white/60 p-6 hover:bg-white hover:border-gray-900/20 transition-colors">
                  <div className="flex items-center justify-between mb-4">
                    <span className="w-11 h-11 rounded-xl bg-host flex items-center justify-center">
                      <Icon size={20} className="text-gray-900" />
                    </span>
                    {tool.comingSoon && (
                      <span className="text-[10px] font-display font-bold uppercase tracking-wider rounded-full bg-gray-900 px-2.5 py-1 text-white">
                        Coming soon
                      </span>
                    )}
                  </div>
                  <h3 className="font-display font-bold text-lg mb-1.5">{tool.name}</h3>
                  <p className="text-gray-600 text-sm leading-relaxed">{tool.short}</p>
                </div>
              </AnimatedSection>
            );
          })}
        </div>
      </div>
    </section>
  );
}
