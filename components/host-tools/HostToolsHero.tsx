import Link from "next/link";
import { ArrowRight, CalendarCheck, Check, MessageSquareText, Sparkles } from "lucide-react";
import AnimatedSection from "@/components/ui/AnimatedSection";
import { FromPrice } from "@/components/pricing/FoundingOffer";
import PathBadge from "@/components/paths/PathBadge";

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
              href="/signup"
              className="inline-flex items-center justify-center gap-2 bg-gray-900 text-white font-display font-bold text-base px-8 py-4 rounded-full shadow-xl shadow-gray-900/20 hover:bg-gray-800 hover:scale-105 transition-all duration-200"
            >
              Get started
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
          <MorningPreview />
        </AnimatedSection>
      </div>
    </section>
  );
}

// An illustration of the tools at work, built in HTML rather than a
// screenshot so it stays crisp and on-brand.
function MorningPreview() {
  return (
    <figure className="relative max-w-md mx-auto lg:ml-auto">
      <div className="space-y-4">
        <PreviewCard icon={CalendarCheck} label="Cleaning Scheduler" className="lg:-translate-x-8">
          <p className="text-sm text-gray-500">Check-out clean · Saturday</p>
          <p className="font-display font-bold text-gray-900">Harbour View Loft</p>
          <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-semibold text-emerald-800">
            <Check size={12} /> Mere confirmed she&apos;ll be there
          </span>
        </PreviewCard>

        <PreviewCard icon={MessageSquareText} label="AI Guest Replies" className="lg:translate-x-6">
          <p className="rounded-2xl rounded-tl-sm bg-gray-100 px-3.5 py-2 text-sm text-gray-800 w-fit">
            Hi! What&apos;s the wifi password? 🙏
          </p>
          <p className="mt-2 ml-auto rounded-2xl rounded-tr-sm bg-gray-900 px-3.5 py-2 text-sm text-white w-fit max-w-[85%]">
            Hi Sam! It&apos;s on the card by the fridge: HarbourView / sunset2024. Enjoy your stay!
          </p>
          <div className="mt-3 flex items-center gap-2">
            <span className="rounded-full bg-gray-900 px-3 py-1 text-xs font-display font-semibold text-white">Approve &amp; send</span>
            <span className="text-xs text-gray-500">Drafted from your house info</span>
          </div>
        </PreviewCard>

        <PreviewCard icon={Sparkles} label="Listing Optimiser" className="lg:-translate-x-2">
          <p className="text-sm text-gray-400 line-through">Cosy 2 bedroom unit close to town</p>
          <p className="font-display font-bold text-gray-900 leading-snug">
            Sunny 2-Bed Loft with Harbour Views, Walk to Cafés
          </p>
        </PreviewCard>
      </div>
      <figcaption className="mt-5 text-center text-xs text-gray-700">Example of a morning with Host Tools</figcaption>
    </figure>
  );
}

function PreviewCard({
  icon: Icon,
  label,
  className = "",
  children,
}: {
  icon: typeof Check;
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`rounded-2xl bg-white p-5 shadow-xl shadow-gray-900/10 border border-white text-gray-900 ${className}`}>
      <p className="flex items-center gap-2 text-[11px] font-display font-bold uppercase tracking-wider text-gray-500 mb-3">
        <span className="w-6 h-6 rounded-lg bg-host flex items-center justify-center">
          <Icon size={13} className="text-gray-900" />
        </span>
        {label}
      </p>
      {children}
    </div>
  );
}
