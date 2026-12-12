import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NEWSLETTER_EMAILS_ENABLED } from "@/lib/newsletter/flags";
import ConfirmSubscription from "@/components/layout/ConfirmSubscription";

export const metadata: Metadata = {
  title: "Confirm your subscription — AutoBNBs",
  robots: { index: false, follow: false },
};

// The link in the newsletter confirmation email (lib/newsletter/subscribers.ts; only while NEWSLETTER_EMAILS_ENABLED=true). The
// visitor confirms with a button, so link scanners can't subscribe anyone.
export default function ConfirmNewsletterPage({ searchParams }: { searchParams: { token?: string } }) {
  if (!NEWSLETTER_EMAILS_ENABLED) notFound();
  return (
    <section className="bg-stone-50 px-4 pb-24 pt-32 sm:pt-40">
      <div className="mx-auto max-w-md rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
        <ConfirmSubscription token={typeof searchParams.token === "string" ? searchParams.token : ""} />
      </div>
    </section>
  );
}
