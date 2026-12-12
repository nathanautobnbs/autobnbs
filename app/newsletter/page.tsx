import type { Metadata } from "next";
import Link from "next/link";
import { Newspaper } from "lucide-react";
import IssueList from "@/components/newsletter/IssueList";
import { publishedIssues } from "@/lib/newsletter/store";

export const metadata: Metadata = {
  title: "Newsletter — AutoBNBs",
  description: "Every AutoBNBs newsletter: practical tips for Airbnb hosts in New Zealand, platform changes and Host Tools news.",
  alternates: { canonical: "https://www.autobnbs.com/newsletter" },
};

// Re-read at most every five minutes.
export const revalidate = 300;

// The public archive: every published issue, newest first (the same as
// dashboard > Newsletter). Issues open to their full text; the text is in
// the page either way, for search engines.
export default async function NewsletterArchivePage() {
  const issues = await publishedIssues().catch(() => []);
  return (
    <section className="bg-stone-50 px-4 pb-24 pt-28 sm:px-6 sm:pt-36 lg:px-8">
      <div className="mx-auto max-w-3xl">
        <span className="inline-flex items-center gap-2 font-display text-xs font-semibold uppercase tracking-widest text-pink-700">
          <Newspaper size={14} aria-hidden /> Newsletter
        </span>
        <h1 className="mt-2 font-display text-3xl font-extrabold text-gray-900 sm:text-4xl">Hosting tips and AutoBNBs news</h1>
        <p className="mt-3 max-w-2xl text-gray-600">
          Practical tips for Airbnb hosts, platform changes worth knowing about, and what&apos;s new in Host Tools. To get
          each issue by email,{" "}
          <Link href="#newsletter-email" className="font-semibold text-pink-700 underline underline-offset-2">
            subscribe at the bottom of the page
          </Link>
          .
        </p>
        <div className="mt-8">
          {issues.length === 0 ? (
            <p className="rounded-2xl border border-gray-200 bg-white p-6 text-gray-600">The first issue is on its way. Check back soon.</p>
          ) : (
            <IssueList issues={issues} />
          )}
        </div>
      </div>
    </section>
  );
}
