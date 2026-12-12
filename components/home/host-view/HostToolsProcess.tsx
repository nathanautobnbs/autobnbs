import Link from "next/link";
import { UserPlus, Users, Coffee, ArrowRight } from "lucide-react";
import AnimatedSection from "@/components/ui/AnimatedSection";

// The Host Tools version of HowItWorksHome: same layout.

const steps = [
  {
    number: "01",
    icon: UserPlus,
    title: "Sign Up & Add Your Property",
    description:
      "Create your account, add your property and link your Airbnb calendar. Every check-out becomes a cleaning job, ready to send to your cleaner.",
  },
  {
    number: "02",
    icon: Users,
    title: "Add Our Co-host",
    description:
      "For AI guest replies, invite our co-host, autobnbshosttools@gmail.com, to your listing with messaging access. The AI drafts replies for you, with automatic sending coming soon. Remove the co-host anytime.",
  },
  {
    number: "03",
    icon: Coffee,
    title: "Get Your Time Back",
    description:
      "The AI handles the busywork, from your cleaning jobs to listing upgrades. You step in only when something needs you.",
  },
];

// While AI Guest Replies is "Coming soon", step 02 is the calendar instead
// of the co-host invite.
const noCoHostStep = {
  number: "02",
  icon: Users,
  title: "Send Your First Clean",
  description:
    "Pick your cleaner for each property. Every new booking becomes a job they confirm from their phone, no app needed.",
};

export default function HostToolsProcess({ guestRepliesLive }: { guestRepliesLive: boolean }) {
  const shown = guestRepliesLive ? steps : steps.map((s) => (s.number === "02" ? noCoHostStep : s));
  return (
    <section className="py-24 lg:py-32 relative overflow-hidden">
      {/* Background */}
      <div className="absolute inset-0 bg-navy-800" />
      <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-host-deep/40 to-transparent" />
      <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-host-deep/40 to-transparent" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <AnimatedSection className="text-center mb-16">
          <span className="inline-block text-gray-600 font-display font-semibold text-sm uppercase tracking-widest mb-4">
            The Process
          </span>
          <h2 className="font-display font-extrabold text-4xl sm:text-5xl text-gray-900 mb-5 tracking-tight">
            Set Up in Three Steps
          </h2>
          <p className="text-gray-500 text-lg max-w-xl mx-auto leading-relaxed">
            Simple to set up, and your Airbnb login, prices and calendar stay exactly as they are.
          </p>
        </AnimatedSection>

        {/* Steps */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-6 mb-14">
          {shown.map((step, i) => {
            const Icon = step.icon;
            return (
              <AnimatedSection key={step.number} delay={i * 100} className="relative">
                {/* Connector line (desktop only) */}
                {i < shown.length - 1 && (
                  <div className="hidden lg:block absolute top-12 left-[calc(50%+80px)] right-0 h-px bg-gradient-to-r from-host-deep/50 to-transparent z-10" />
                )}
                <div className="relative flex flex-col items-center text-center p-8">
                  {/* Number + icon */}
                  <div className="relative mb-6">
                    <div className="w-20 h-20 rounded-2xl bg-navy-900 border border-host-deep/40 flex items-center justify-center shadow-xl shadow-stone-200">
                      <Icon size={28} className="text-gray-600" />
                    </div>
                    <div className="absolute -top-3 -right-3 w-7 h-7 rounded-full bg-host flex items-center justify-center">
                      <span className="font-display font-black text-gray-900 text-[10px]">{step.number}</span>
                    </div>
                  </div>
                  <h3 className="font-display font-bold text-gray-900 text-xl mb-3">{step.title}</h3>
                  <p className="text-gray-500 text-sm leading-relaxed">{step.description}</p>
                </div>
              </AnimatedSection>
            );
          })}
        </div>

        {/* CTA */}
        <AnimatedSection className="text-center">
          <Link
            href="/host-tools"
            className="inline-flex items-center gap-2 text-gray-600 hover:text-gray-900 font-display font-semibold text-base transition-colors group"
          >
            Learn more about Host Tools
            <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
          </Link>
        </AnimatedSection>
      </div>
    </section>
  );
}
