import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown, Mail } from "lucide-react";
import AnimatedSection from "@/components/ui/AnimatedSection";
import UpdateListingSteps from "@/components/listing/UpdateListingGuide";
import OpenFromHash from "@/components/help/OpenFromHash";
import { HOST_TOOLS_PLAN, priceWithGst } from "@/lib/billing/plans";
import { CO_HOST_EMAIL, COMPANY } from "@/lib/legal";
import { guestRepliesAvailable } from "@/lib/guest-replies/availability";

export const metadata: Metadata = {
  title: "Help — AutoBNBs Host Tools",
  description:
    "Quick answers for Host Tools: adding the AutoBNBs co-host on Airbnb, finding your Airbnb iCal link, updating your listing, usage limits, adding or removing properties and cancelling.",
  alternates: { canonical: "https://www.autobnbs.com/help" },
};

const plan = HOST_TOOLS_PLAN;

const faqs: { id: string; q: string; a: React.ReactNode }[] = [
  {
    id: "co-host",
    q: "How do I add AutoBNBs as a co-host on Airbnb?",
    a: (
      <>
        <p>
          AI Guest Replies reads guest messages and drafts replies through our co-host account,{" "}
          <Strong>{CO_HOST_EMAIL}</Strong>. (Automatic sending is coming soon.) Add it once per listing:
        </p>
        <ol className="list-decimal pl-5 space-y-1">
          <li>
            On Airbnb, go to <Strong>Listings</Strong> and open the listing.
          </li>
          <li>
            Open <Strong>Co-hosts</Strong> and choose <Strong>Invite a co-host</Strong>.
          </li>
          <li>
            Enter exactly <Strong>{CO_HOST_EMAIL}</Strong> (our co-host account).
          </li>
          <li>
            For permissions, pick the lowest level that still includes <Strong>guest messaging</Strong>. We don&apos;t
            need access to pricing, your calendar or payouts.
          </li>
          <li>Send the invite.</li>
        </ol>
        <p>
          We accept it and check that messages come through. Then the property shows as Connected in AI Guest Replies.
          You can remove us as a co-host in Airbnb at any time.
        </p>
      </>
    ),
  },
  {
    id: "ical",
    q: "Where do I find my Airbnb iCal link?",
    a: (
      <>
        <p>The Cleaning Scheduler uses it to see your check-outs.</p>
        <ol className="list-decimal pl-5 space-y-1">
          <li>
            On Airbnb (on a computer), go to <Strong>Listings</Strong> and open the listing.
          </li>
          <li>
            Open the <Strong>Availability</Strong> settings and choose <Strong>Connect calendars</Strong> (under
            calendar sync).
          </li>
          <li>
            Copy the <Strong>Airbnb calendar link</Strong>. It ends in <code>.ics</code>, e.g.{" "}
            <code className="break-all">https://www.airbnb.co.nz/calendar/ical/12345678.ics?s=…</code>
          </li>
          <li>
            Paste it into the property on the <Strong>Properties</Strong> tab of your dashboard.
          </li>
        </ol>
        <p>Treat it like a password: anyone with the link can see your booked dates.</p>
      </>
    ),
  },
  {
    id: "usage",
    q: "How do usage limits work?",
    a: (
      <>
        <p>Your plan includes these each month, shared across your whole account (not per property):</p>
        <ul className="list-disc pl-5 space-y-1">
          <li>{plan.walkthroughVideosPerMonth} Walkthrough Builder videos</li>
          <li>{plan.aiEnhancesPerMonth} Image Refinery AI enhances</li>
          <li>
            {plan.listingOptimisationsPerMonth} Listing Optimiser optimisations (regenerating one section counts as a
            fifth of one)
          </li>
          <li>{plan.cleaningEmailsPerMonth} cleaner emails (job emails and chat messages to cleaners)</li>
        </ul>
        <p>
          They reset on the 1st of each month, New Zealand time, and unused amounts don&apos;t roll over. Each tool
          shows how much you have left, and Billing shows all of them. If you reach a limit, that tool pauses until
          the 1st. Everything else keeps working.
        </p>
      </>
    ),
  },
  {
    id: "properties",
    q: "How do I add or remove properties?",
    a: (
      <>
        <p>
          Your properties live on the <Strong>Properties</Strong> tab of your dashboard. Every tool uses that one list,
          and you can also edit it from the Cleaning Scheduler.
        </p>
        <ul className="list-disc pl-5 space-y-1">
          <li>
            <Strong>Adding:</Strong> choose <Strong>Add property</Strong> and enter its name, street address and Airbnb
            iCal link. Your plan covers a set number of properties. To add more, raise the number under{" "}
            <Strong>Billing</Strong>. Each extra property is {priceWithGst(plan.additionalPropertyPrice)} a month,
            charged in full when you add it.
          </li>
          <li>
            <Strong>Removing:</Strong> delete the property on the Properties tab. This also deletes its synced
            bookings and cleaning jobs. Then lower the number of properties under Billing. Your price drops from your
            next billing date. There&apos;s no refund for the current month.
          </li>
        </ul>
        <p>
          The details are in our{" "}
          <TextLink href="/refunds">Cancellation &amp; Refund Policy</TextLink>.
        </p>
      </>
    ),
  },
  {
    id: "cancel",
    q: "How do I cancel?",
    a: (
      <>
        <p>
          In your dashboard, open <Strong>Billing</Strong> and choose <Strong>Cancel subscription</Strong>. This opens
          Stripe&apos;s secure billing portal, where you confirm it.
        </p>
        <ul className="list-disc pl-5 space-y-1">
          <li>Your subscription ends at the end of the month you&apos;ve paid for. You keep access until then.</li>
          <li>You won&apos;t be charged again.</li>
          <li>Changed your mind? You can keep your subscription from the same portal any time before it ends.</li>
        </ul>
        <p>
          See the <TextLink href="/refunds">Cancellation &amp; Refund Policy</TextLink> for refunds.
        </p>
      </>
    ),
  },
  {
    id: "update-listing",
    q: "How do I update my Airbnb listing with the Listing Optimiser's results?",
    a: <UpdateListingSteps />,
  },
  {
    id: "contact",
    q: "How do I contact you?",
    a: (
      <p>
        Email us at <TextLink href={`mailto:${COMPANY.email}`}>{COMPANY.email}</TextLink>. We reply within one business
        day.
      </p>
    ),
  },
];

// Re-rendered every 10 minutes, so AI Guest Replies' "Coming soon" state
// follows the Hospitable API (lib/guest-replies/availability.ts).
export const revalidate = 600;

// Shown instead of the co-host steps while AI Guest Replies can't run.
const COMING_SOON = {
  id: "co-host",
  q: "Is AI Guest Replies available yet?",
  a: (
    <p>
      Not yet: AI Guest Replies is coming soon, and there&apos;s nothing to set up for it until then. It&apos;ll be part of
      your plan at no extra cost.
    </p>
  ),
};

export default async function HelpPage() {
  const shownFaqs = (await guestRepliesAvailable()) ? faqs : faqs.map((f) => (f.id === "co-host" ? COMING_SOON : f));
  return (
    <div className="bg-white">
      <div className="relative pt-32 pb-16 overflow-hidden bg-gold-600">
        <div className="relative max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <AnimatedSection>
            <span className="inline-block text-gray-700 font-display font-semibold text-sm uppercase tracking-widest mb-4">
              Host Tools
            </span>
            <h1 className="font-display font-extrabold text-4xl sm:text-5xl text-gray-900 mb-5 tracking-tight">Help</h1>
            <p className="text-gray-600 text-lg leading-relaxed">Quick answers to the questions hosts ask most.</p>
            <p className="mt-4 text-sm text-gray-700">
              Looking for how to use a part of your dashboard?{" "}
              <Link href="/help/dashboard" className="font-semibold text-gray-900 underline underline-offset-4">
                See the step-by-step dashboard guides
              </Link>
            </p>
          </AnimatedSection>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 pb-24">
        <OpenFromHash />
        <div className="glass-card rounded-2xl px-6 sm:px-8">
          {shownFaqs.map((f) => (
            <details key={f.id} id={f.id} className="group scroll-mt-28 border-b border-gray-100 last:border-0">
              <summary className="flex items-center justify-between gap-4 py-5 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <span className="font-display font-semibold text-gray-900 text-base leading-snug">{f.q}</span>
                <span className="shrink-0 w-7 h-7 rounded-full bg-gold-600 flex items-center justify-center">
                  <ChevronDown size={14} className="text-gray-900 transition-transform group-open:rotate-180" />
                </span>
              </summary>
              <div className="pb-6 text-gray-600 text-sm leading-relaxed space-y-3">{f.a}</div>
            </details>
          ))}
        </div>

        <div className="glass-card rounded-2xl p-8 mt-10 text-center">
          <h2 className="font-display font-bold text-gray-900 text-xl mb-2">Still stuck?</h2>
          <p className="text-gray-500 text-sm mb-6">Email us and we&apos;ll get back to you within one business day.</p>
          <a
            href={`mailto:${COMPANY.email}`}
            className="inline-flex items-center gap-2 min-h-11 bg-gray-900 text-white font-display font-bold text-sm px-7 py-3 rounded-full shadow-lg hover:bg-gray-800 transition-colors"
          >
            <Mail size={16} />
            {COMPANY.email}
          </a>
          <p className="text-gray-500 text-sm mt-6">
            <Link href="/dashboard" className="inline-flex items-center min-h-11 font-medium text-gray-900 underline">
              Back to your dashboard
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

function Strong({ children }: { children: React.ReactNode }) {
  return <strong className="font-semibold text-gray-900">{children}</strong>;
}

function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} className="font-medium text-gray-900 underline">
      {children}
    </a>
  );
}
