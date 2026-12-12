import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, Hand, KeyRound, Timer, UserPlus, House, MessageSquareText, Users, type LucideIcon } from "lucide-react";
import AnimatedSection from "@/components/ui/AnimatedSection";
import FAQAccordion from "@/components/faq/FAQAccordion";
import HostToolsHero from "@/components/host-tools/HostToolsHero";
import { marketingTools } from "@/components/host-tools/tools";
import { guestRepliesAvailable } from "@/lib/guest-replies/availability";
import ToolScreenshot from "@/components/host-tools/ToolScreenshot";
import { PayoffBadges, PayoffLine } from "@/components/host-tools/Payoff";
import HostToolsPlan from "@/components/pricing/HostToolsPlan";
import PathComparison from "@/components/paths/PathComparison";
import { HOST_TOOLS_PLAN, priceWithGst } from "@/lib/billing/plans";
import { CO_HOST_EMAIL } from "@/lib/legal";

const description =
  "Already hosting on Airbnb? Host Tools books your cleaners, drafts replies to everyday guest questions and upgrades your listing, photos and video tour, while you keep full control. Flat monthly price, cancel anytime.";

export const metadata: Metadata = {
  title: "Host Tools: Automate Your Airbnb, Stay in Control",
  description,
  alternates: { canonical: "https://www.autobnbs.com/host-tools" },
  openGraph: {
    title: "AutoBNBs Host Tools: Keep Control, Get Your Time Back",
    description,
    url: "https://www.autobnbs.com/host-tools",
    images: [{ url: "/logoman.png" }],
  },
};

const plan = HOST_TOOLS_PLAN;

const principles: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: KeyRound,
    title: "Your listing, your rules",
    body: "Your Airbnb account, prices, calendar and payouts stay exactly as they are. We never change them.",
  },
  {
    icon: Hand,
    title: "You decide what's automated",
    body: "Send cleaning jobs yourself or in one click. The AI drafts guest replies for you, with automatic sending coming soon.",
  },
  {
    icon: Timer,
    title: "Hours back every week",
    body: "No more chasing cleaners, answering the same wifi question or rewriting your listing late at night.",
  },
];

const steps: { icon: LucideIcon; title: string; body: React.ReactNode }[] = [
  {
    icon: UserPlus,
    title: "Sign up",
    body: "Create your account and choose how many properties. It takes a couple of minutes, and you can change it anytime.",
  },
  {
    icon: House,
    title: "Add your property",
    body: "Add its name, address and Airbnb calendar link. Every check-out turns into a cleaning job, ready to send to your cleaner.",
  },
  {
    icon: MessageSquareText,
    title: "Add our co-host for AI replies",
    body: (
      <>
        Invite <strong className="font-semibold text-gray-900">{CO_HOST_EMAIL}</strong> as a co-host with messaging
        access. We connect it, and the AI starts drafting replies to guests from your house info (automatic sending coming soon). Optional, and removable anytime.
      </>
    ),
  },
];

// Step 3 while AI Guest Replies is "Coming soon".
const CLEANER_STEP = {
  icon: Users,
  title: "Add your cleaner",
  body: "Add their name and email. Jobs are sent automatically and they confirm with one tap.",
};

const faqs = [
  {
    q: "Do I need to give you my Airbnb login?",
    a: "No. Host Tools never asks for your Airbnb password. The Cleaning Scheduler reads your bookings from Airbnb's private calendar link, and AI Guest Replies works through a co-host invite to autobnbshosttools@gmail.com that you send and can remove at any time.",
  },
  {
    q: "Will anything change on my listing without me?",
    a: "No. The Listing Optimiser and Image Refinery give you new text and photos to copy across when you're happy with them. We never change your listing, prices, calendar or payout settings.",
  },
  {
    q: "How does AI Guest Replies decide what to say?",
    a: "It drafts replies only from the house info you write for each property, like wifi, check-in steps, parking and house rules. Anything it can't answer, plus complaints, damage or refund requests, is flagged for you instead. For now the AI drafts replies for you; sending them automatically is coming soon.",
  },
  {
    q: "What does it cost?",
    a: `${priceWithGst(plan.firstPropertyPrice)} a month for your first property and ${priceWithGst(plan.additionalPropertyPrice)} for each extra one, billed monthly in ${plan.currency}. Every tool is included.`,
  },
  {
    q: "Are there usage limits?",
    a: `Each month you get ${plan.walkthroughVideosPerMonth} walkthrough videos, ${plan.aiEnhancesPerMonth} AI photo enhances, ${plan.listingOptimisationsPerMonth} listing optimisations and ${plan.cleaningEmailsPerMonth} cleaner emails, shared across your account. They reset on the 1st.`,
  },
  {
    q: "Is there a contract?",
    a: "No. It's a monthly plan you can cancel anytime from Billing in your dashboard. You keep access until the end of the month you've paid for.",
  },
  {
    q: "What if I'd rather hand it all over later?",
    a: "Easy. Get in touch and we'll talk you through our full management service, where we run the listing for you on commission.",
  },
];

// Re-rendered every 10 minutes, so AI Guest Replies' "Coming soon" state
// follows the Hospitable API (lib/guest-replies/availability.ts).
export const revalidate = 600;

// While AI Guest Replies is "Coming soon": no co-host step or co-host FAQs.
const NO_CO_HOST_FAQS: Record<string, string | null> = {
  "Do I need to give you my Airbnb login?":
    "No. Host Tools never asks for your Airbnb password. The Cleaning Scheduler reads your bookings from Airbnb's private calendar link.",
  "How does AI Guest Replies decide what to say?": null,
};

export default async function HostToolsPage() {
  const live = await guestRepliesAvailable();
  const tools = marketingTools(live);
  // Step 3 is the co-host invite once guest replies are live; until then, the cleaner.
  const shownSteps = live ? steps : steps.map((s) => (s.icon === MessageSquareText ? CLEANER_STEP : s));
  const shownFaqs = live
    ? faqs
    : faqs.flatMap((f) => (f.q in NO_CO_HOST_FAQS ? (NO_CO_HOST_FAQS[f.q] ? [{ ...f, a: NO_CO_HOST_FAQS[f.q]! }] : []) : [f]));
  const shownPrinciples = live
    ? principles
    : principles.map((p) => (p.title === "You decide what's automated" ? { ...p, body: "Send cleaning jobs yourself or in one click, and copy only the listing changes you like." } : p));
  return (
    <div className="bg-white">
      <HostToolsHero />

      {/* If it ain't broke */}
      <section className="py-24 lg:py-32">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <AnimatedSection className="max-w-3xl mb-14">
            <span className="inline-block text-gray-500 font-display font-semibold text-sm uppercase tracking-widest mb-4">
              Why Host Tools
            </span>
            <h2 className="font-display font-extrabold text-4xl sm:text-5xl text-gray-900 tracking-tight leading-[1.08] mb-5">
              If it ain&apos;t broke, don&apos;t fix it.
              <br />
              <span className="text-gray-500">Just make it easier.</span>
            </h2>
            <p className="text-gray-600 text-lg leading-relaxed">
              You don&apos;t need someone else running your Airbnb. You need the busywork gone. Host Tools fits around the
              way you already host, and you stay in charge of every decision.
            </p>
          </AnimatedSection>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {shownPrinciples.map((p, i) => (
              <AnimatedSection key={p.title} delay={i * 90}>
                <div className="h-full rounded-2xl bg-host/50 border border-host-deep p-8">
                  <span className="w-12 h-12 rounded-2xl bg-gray-900 flex items-center justify-center mb-6">
                    <p.icon size={22} className="text-white" />
                  </span>
                  <h3 className="font-display font-bold text-xl text-gray-900 mb-2">{p.title}</h3>
                  <p className="text-gray-700 leading-relaxed">{p.body}</p>
                </div>
              </AnimatedSection>
            ))}
          </div>
        </div>
      </section>

      {/* The tools */}
      <section id="tools" className="py-24 lg:py-32 bg-navy-800 scroll-mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <AnimatedSection className="text-center max-w-2xl mx-auto mb-16">
            <span className="inline-block text-gray-500 font-display font-semibold text-sm uppercase tracking-widest mb-4">
              The tools
            </span>
            <h2 className="font-display font-extrabold text-4xl sm:text-5xl text-gray-900 tracking-tight mb-5">
              Everything that eats your time, handled
            </h2>
            <p className="text-gray-600 text-lg leading-relaxed">All of it included, for every property on your plan.</p>
          </AnimatedSection>

          {/* Each tool next to a screenshot of it, alternating sides. */}
          <div className="space-y-14 lg:space-y-24">
            {tools.map((tool, i) => (
              <AnimatedSection key={tool.name}>
                <div
                  className={`flex flex-col gap-6 lg:gap-14 lg:items-center ${i % 2 === 1 ? "lg:flex-row-reverse" : "lg:flex-row"}`}
                >
                  <article
                    className={`lg:w-[40%] shrink-0 glass-card rounded-2xl p-7 flex flex-col ${tool.comingSoon ? "opacity-90" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-3 mb-5">
                      <span className="w-12 h-12 rounded-2xl bg-host flex items-center justify-center">
                        <tool.icon size={22} className="text-gray-900" />
                      </span>
                      <span className="flex flex-wrap justify-end gap-1.5">
                        <PayoffBadges tags={tool.payoff.tags} />
                        {tool.comingSoon && (
                          <span className="rounded-full bg-gray-900 px-2.5 py-1 text-[10px] font-display font-bold uppercase tracking-wider text-white">
                            Coming soon
                          </span>
                        )}
                      </span>
                    </div>
                    <h3 className="font-display font-bold text-xl text-gray-900 mb-2">{tool.name}</h3>
                    <p className="text-gray-600 text-sm leading-relaxed mb-4">{tool.benefit}</p>
                    <PayoffLine tool={tool} className="mb-5" />
                    <ul className="mt-auto pt-5 section-divider space-y-2">
                      {tool.points.map((point) => (
                        <li key={point} className="flex items-start gap-2 text-sm text-gray-700">
                          <Check size={15} className="shrink-0 mt-0.5 text-gray-900" />
                          {point}
                        </li>
                      ))}
                    </ul>
                  </article>
                  <ToolScreenshot shot={tool.screenshot} sizes="(min-width: 1280px) 700px, (min-width: 1024px) 56vw, 100vw" className="flex-1 min-w-0" />
                </div>
              </AnimatedSection>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-24 lg:py-32">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <AnimatedSection className="text-center max-w-2xl mx-auto mb-16">
            <span className="inline-block text-gray-500 font-display font-semibold text-sm uppercase tracking-widest mb-4">
              How it works
            </span>
            <h2 className="font-display font-extrabold text-4xl sm:text-5xl text-gray-900 tracking-tight">
              Up and running in three steps
            </h2>
          </AnimatedSection>

          <ol className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
            {shownSteps.map((step, i) => (
              <li key={step.title} className="relative">
                <AnimatedSection delay={i * 100}>
                  <span
                    aria-hidden
                    className="block font-display font-extrabold text-7xl text-host-deep leading-none mb-4 select-none"
                  >
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div className="flex items-center gap-3 mb-3">
                    <step.icon size={20} className="text-gray-900 shrink-0" />
                    <h3 className="font-display font-bold text-xl text-gray-900">{step.title}</h3>
                  </div>
                  <p className="text-gray-600 leading-relaxed">{step.body}</p>
                </AnimatedSection>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="py-24 lg:py-32 bg-host scroll-mt-20">
        <HostToolsPlan
          onHost
          guestRepliesLive={live}
          eyebrow="Pricing"
          title="One flat price, every tool"
          intro="Pay monthly for the properties you have. Add or remove properties as you go, and cancel anytime."
        />
      </section>

      <PathComparison />

      {/* FAQ */}
      <section className="py-24 lg:py-32 bg-navy-800">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <AnimatedSection className="text-center mb-12">
            <span className="inline-block text-gray-500 font-display font-semibold text-sm uppercase tracking-widest mb-4">
              FAQ
            </span>
            <h2 className="font-display font-extrabold text-4xl sm:text-5xl text-gray-900 tracking-tight">
              Questions hosts ask us
            </h2>
          </AnimatedSection>
          <AnimatedSection>
            <FAQAccordion groups={[{ category: "Host Tools", items: shownFaqs }]} />
          </AnimatedSection>
          <p className="text-center text-gray-500 text-sm mt-8">
            Setting up already?{" "}
            <Link href="/help" className="font-medium text-gray-900 underline underline-offset-4">
              Visit the help page
            </Link>
          </p>
        </div>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "FAQPage",
              mainEntity: shownFaqs.map((f) => ({
                "@type": "Question",
                name: f.q,
                acceptedAnswer: { "@type": "Answer", text: f.a },
              })),
            }),
          }}
        />
      </section>

      {/* Closing CTA */}
      <section className="py-24 lg:py-28 bg-host-deep text-gray-900">
        <AnimatedSection className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="font-display font-extrabold text-4xl sm:text-5xl tracking-tight leading-tight mb-5">
            Upgrade your Airbnb.
            <br />
            <span className="text-gray-600">Keep the keys.</span>
          </h2>
          <p className="text-gray-700 text-lg leading-relaxed mb-10">
            Spend less time on admin and more on the moments that matter.
          </p>
          <Link
            href="/signup"
            className="inline-flex items-center gap-2 bg-gray-900 text-white font-display font-bold text-base px-9 py-4 rounded-full hover:bg-gray-800 hover:scale-105 transition-all duration-200"
          >
            Get started with Host Tools
            <ArrowRight size={18} />
          </Link>
        </AnimatedSection>
      </section>
    </div>
  );
}
