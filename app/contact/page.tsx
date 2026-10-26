import type { Metadata } from "next";
import Link from "next/link";
import { Mail, Phone, MapPin, Clock } from "lucide-react";
import AnimatedSection from "@/components/ui/AnimatedSection";
import ContactForm from "@/components/contact/ContactForm";
import { turnstileSiteKey } from "@/lib/turnstile";
import { parseInterest, type Interest } from "@/lib/contact/interest";

export const metadata: Metadata = {
  title: "Contact Us: Free Property Audit or Host Tools Chat",
  description:
    "Get in touch with AutoBNBs. Book a free Airbnb property audit for management, ask about Host Tools, or book a free 15-minute chat to help you choose.",
  alternates: {
    canonical: 'https://autobnbs.com/contact',
  },
};

const contactDetails = [
  {
    icon: Mail,
    label: "Email",
    value: "contact@autobnbs.com",
    href: "mailto:contact@autobnbs.com",
  },
  {
    icon: Phone,
    label: "Phone",
    value: "022 368 2143",
    href: "tel:+64223682143",
  },
  {
    icon: MapPin,
    label: "Based in",
    value: "Christchurch, New Zealand",
    href: null,
  },
  {
    icon: Clock,
    label: "Response time",
    value: "Within one business day",
    href: null,
  },
];

// The page's own copy follows ?interest= (which also pre-selects the
// form), in that path's colours. No interest: the management audit copy.
const COPY: Record<
  Interest,
  {
    eyebrow: string;
    lines: [string, string];
    intro: string;
    expectIntro: string;
    expect: string[];
    header: string;
    dark: boolean;
  }
> = {
  management: {
    eyebrow: "Get Started",
    lines: ["Let's Talk About", "Your Property."],
    intro:
      "Book a free, no-obligation property audit. We'll assess your property's short-term rental potential and share exactly how AutoBNBs would manage and grow your returns.",
    expectIntro: "Fill out the form and we'll review your property details before getting back to you. Our free audit includes:",
    expect: [
      "Estimated monthly earnings for your property",
      "Analysis of competing listings in your area",
      "Our recommended pricing and positioning strategy",
      "A clear walkthrough of how we'd manage it",
      "Answers to any questions you have",
    ],
    header: "bg-gold-600",
    dark: false,
  },
  "host-tools": {
    eyebrow: "Host Tools",
    lines: ["Let's Talk About", "Your Hosting."],
    intro:
      "Questions before you sign up? Tell us how you host now and we'll show you how Host Tools fits around it, with no obligation.",
    expectIntro: "We'll get back to you within one business day with:",
    expect: [
      "Which tools would save you the most time",
      "How the Cleaning Scheduler works with your cleaners",
      "How AI Guest Replies would answer your guests",
      "Pricing for your number of properties",
      "Answers to any questions you have",
    ],
    header: "bg-host",
    dark: true,
  },
  unsure: {
    eyebrow: "Not Sure Yet?",
    lines: ["Let's Find", "Your Best Fit."],
    intro:
      "Book a free 15-minute chat. Tell us where you're at and we'll help you choose between Management and Host Tools.",
    expectIntro: "On a quick, no-pressure call we'll cover:",
    expect: [
      "How you host now, or plan to",
      "Whether Management or Host Tools suits you better",
      "What each would cost for your property",
      "Answers to any questions you have",
    ],
    header: "bg-gradient-to-br from-gold-600 to-host-tint",
    dark: false,
  },
};

// ?interest=management, host-tools or unsure pre-selects the form.
export default function ContactPage({ searchParams }: { searchParams: { interest?: string } }) {
  const interest = parseInterest(searchParams.interest);
  const copy = COPY[interest ?? "management"];
  return (
    <div className="bg-white">
      {/* Page header */}
      <div className={`relative pt-32 pb-20 overflow-hidden ${copy.header}`}>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <AnimatedSection>
            <span
              className={`inline-block font-display font-semibold text-sm uppercase tracking-widest mb-4 ${
                copy.dark ? "text-white/90" : "text-gray-700"
              }`}
            >
              {copy.eyebrow}
            </span>
            <h1
              className={`font-display font-extrabold text-5xl sm:text-6xl lg:text-7xl mb-6 tracking-tight ${
                copy.dark ? "text-white" : "text-gray-900"
              }`}
            >
              {copy.lines[0]}
              <br />
              <span className={copy.dark ? "text-gold-600" : "text-gray-700"}>{copy.lines[1]}</span>
            </h1>
            <p
              className={`text-lg sm:text-xl max-w-2xl mx-auto leading-relaxed ${
                copy.dark ? "text-white/90" : "text-gray-600"
              }`}
            >
              {copy.intro}
            </p>
          </AnimatedSection>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-10 lg:gap-16">
          {/* Sidebar info */}
          <div className="lg:col-span-1">
            <AnimatedSection>
              <div className="mb-8">
                <h2 className="font-display font-bold text-gray-900 text-2xl mb-3">
                  What to Expect
                </h2>
                <p className="text-gray-500 text-sm leading-relaxed">{copy.expectIntro}</p>
                <ul className="mt-4 flex flex-col gap-3">
                  {copy.expect.map((item) => (
                    <li key={item} className="flex items-start gap-3 text-sm text-gray-600">
                      <span
                        className={`w-1.5 h-1.5 rounded-full mt-2 shrink-0 ${interest === "host-tools" ? "bg-host" : "bg-gray-900"}`}
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                {interest === "host-tools" && (
                  <p className="mt-5 text-sm text-gray-600">
                    Ready already?{" "}
                    <Link href="/signup" className="font-display font-semibold text-host-deep underline underline-offset-4">
                      Sign up for Host Tools
                    </Link>
                  </p>
                )}
              </div>

              {/* Contact details */}
              <div className="flex flex-col gap-4">
                {contactDetails.map((detail) => {
                  const Icon = detail.icon;
                  return (
                    <div key={detail.label} className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-xl bg-gold-500/10 border border-gold-500/15 flex items-center justify-center shrink-0">
                        <Icon size={16} className="text-gray-600" />
                      </div>
                      <div>
                        <div className="text-gray-400 text-xs uppercase tracking-wider font-medium">
                          {detail.label}
                        </div>
                        {detail.href ? (
                          <a
                            href={detail.href}
                            className="text-gray-700 text-sm hover:text-gray-600 transition-colors"
                          >
                            {detail.value}
                          </a>
                        ) : (
                          <div className="text-gray-700 text-sm">{detail.value}</div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </AnimatedSection>
          </div>

          {/* Form */}
          <div className="lg:col-span-2">
            <AnimatedSection delay={100}>
              <ContactForm turnstileSiteKey={turnstileSiteKey()} initialInterest={interest} />
            </AnimatedSection>
          </div>
        </div>
      </div>
    </div>
  );
}
