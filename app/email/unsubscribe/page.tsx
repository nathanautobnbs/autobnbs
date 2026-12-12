import type { Metadata } from "next";
import UnsubscribeButton from "@/components/layout/UnsubscribeButton";

export const metadata: Metadata = {
  title: "Unsubscribe — AutoBNBs",
  robots: { index: false, follow: false },
};

// The unsubscribe link in optional emails (lib/email/unsubscribe.ts). A
// button, so email link-scanners can't unsubscribe anyone.
export default function UnsubscribePage({ searchParams }: { searchParams: { token?: string } }) {
  return (
    <section className="bg-stone-50 px-4 pb-24 pt-32 sm:pt-40">
      <div className="mx-auto max-w-md rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
        <UnsubscribeButton token={typeof searchParams.token === "string" ? searchParams.token : ""} />
      </div>
    </section>
  );
}
