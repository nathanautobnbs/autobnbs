import Link from "next/link";
import { ArrowRight } from "lucide-react";
import AnimatedSection from "@/components/ui/AnimatedSection";
import { FromPrice } from "@/components/pricing/FoundingOffer";
import PathBadge from "@/components/paths/PathBadge";
import HeroVideo from "./HeroVideo";

export default function HostToolsHero() {
  return (
    <section className="relative pt-32 pb-20 lg:pt-40 lg:pb-28 overflow-hidden bg-host text-gray-900">
      <div className="absolute -top-24 right-0 w-[36rem] h-[36rem] rounded-full bg-white/40 blur-[120px] pointer-events-none" />
      <div className="absolute -bottom-40 -left-24 w-[30rem] h-[30rem] rounded-full bg-host-deep/60 blur-[100px] pointer-events-none" />
      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-2 gap-14 lg:gap-12 items-center">
        <AnimatedSection>
          <PathBadge path="host-tools" on="host" className="mb-7" />
          <h1 className="font-display font-extrabold text-5xl sm:text-6xl lg:text-7xl text-gray-900 tracking-tight leading-[1.02] mb-7">
            Keep control.
            <br />
            <span className="text-gray-600">Get your time back.</span>
          </h1>
          <p className="text-gray-700 text-lg sm:text-xl leading-relaxed max-w-xl mb-10">
            You&apos;ve built a listing that works. Host Tools takes the repetitive jobs off your plate, so you can
            upgrade your Airbnb and enjoy the moments that matter.
          </p>
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <Link
              href="/contact?interest=host-tools"
              className="inline-flex items-center justify-center gap-2 bg-gray-900 text-white font-display font-bold text-base px-8 py-4 rounded-full shadow-xl shadow-gray-900/20 hover:bg-gray-800 hover:scale-105 transition-all duration-200"
            >
              Opening Wednesday: get notified
              <ArrowRight size={18} />
            </Link>
            <Link
              href="#pricing"
              className="inline-flex items-center justify-center gap-2 border border-gray-900/20 bg-white/60 text-gray-900 font-display font-semibold text-base px-7 py-4 rounded-full hover:bg-white transition-colors"
            >
              From <FromPrice />
            </Link>
          </div>
          <p className="text-gray-700 text-sm mt-5">Monthly plan, cancel anytime. Every tool included.</p>
        </AnimatedSection>

        <AnimatedSection delay={150}>
          <HeroVideo />
        </AnimatedSection>
      </div>
    </section>
  );
}
