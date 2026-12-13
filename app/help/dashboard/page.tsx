import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import AnimatedSection from "@/components/ui/AnimatedSection";
import OpenFromHash from "@/components/help/OpenFromHash";
import { DASHBOARD_GUIDES } from "@/lib/help/dashboardGuides";

export const metadata: Metadata = {
  title: "Dashboard guides — AutoBNBs Host Tools",
  description:
    "Step-by-step guides to every part of the Host Tools dashboard: Overview, Properties, Cleaning Scheduler and Calendar, Listing Optimiser, Image Refinery, Walkthrough Builder, Event Finder, Reports, Newsletter, Billing, Account and email settings.",
  alternates: { canonical: "https://www.autobnbs.com/help/dashboard" },
};

export default function DashboardGuidesPage() {
  return (
    <div className="bg-white">
      <div className="relative pt-32 pb-16 overflow-hidden bg-gold-600">
        <div className="relative max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <AnimatedSection>
            <span className="inline-block text-gray-700 font-display font-semibold text-sm uppercase tracking-widest mb-4">
              Host Tools Help
            </span>
            <h1 className="font-display font-extrabold text-4xl sm:text-5xl text-gray-900 mb-5 tracking-tight">Dashboard guides</h1>
            <p className="text-gray-600 text-lg leading-relaxed">Step by step, for every part of your dashboard.</p>
          </AnimatedSection>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 pb-24">
        <OpenFromHash />
        <div className="glass-card rounded-2xl px-6 sm:px-8">
          {DASHBOARD_GUIDES.map((g) => (
            <details key={g.id} id={g.id} className="group scroll-mt-28 border-b border-gray-100 last:border-0">
              <summary className="flex items-center justify-between gap-4 py-5 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <span className="font-display font-semibold text-gray-900 text-base leading-snug">{g.title}</span>
                <span className="shrink-0 w-7 h-7 rounded-full bg-gold-600 flex items-center justify-center">
                  <ChevronDown size={14} className="text-gray-900 transition-transform group-open:rotate-180" />
                </span>
              </summary>
              <div className="pb-6 text-gray-600 text-sm leading-relaxed space-y-3">
                <p>{g.intro}</p>
                <p>
                  <strong className="font-semibold text-gray-900">Where:</strong> {g.where}
                </p>
                {g.sections.map((s, i) => (
                  <div key={i} className="space-y-1.5">
                    {s.heading && <h3 className="font-display font-semibold text-gray-900">{s.heading}</h3>}
                    <ol className="list-decimal pl-5 space-y-1">
                      {s.steps.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            </details>
          ))}
        </div>

        <p className="text-center text-gray-500 text-sm mt-10">
          More answers on the{" "}
          <Link href="/help" className="font-medium text-gray-900 underline">
            Help page
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
