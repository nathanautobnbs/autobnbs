import type { Metadata } from "next";
import AnimatedSection from "@/components/ui/AnimatedSection";
import SignupForm from "@/components/signup/SignupForm";
import { guestRepliesAvailable } from "@/lib/guest-replies/availability";
import { HOST_TOOLS_PLAN, clampProperties } from "@/lib/billing/plans";

export const metadata: Metadata = {
  title: "Sign Up for Host Tools",
  description:
    "Create your AutoBNBs Host Tools account and manage your Airbnb listings yourself with our cleaning, listing, photo, video and guest messaging tools.",
  robots: {
    index: false,
    follow: false,
  },
};

// /signup?properties=3 starts the form at 3 properties (the /pricing
// calculator links here with its value).
export default async function SignupPage({ searchParams }: { searchParams: { properties?: string } }) {
  const initialProperties = clampProperties(Number(searchParams.properties ?? HOST_TOOLS_PLAN.minProperties));

  return (
    <div className="bg-white">
      <div className="relative pt-32 pb-20 overflow-hidden bg-gold-600">
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <AnimatedSection>
            <span className="inline-block text-gray-700 font-display font-semibold text-sm uppercase tracking-widest mb-4">
              {HOST_TOOLS_PLAN.name}
            </span>
            <h1 className="font-display font-extrabold text-5xl sm:text-6xl text-gray-900 mb-6 tracking-tight">
              Manage It Yourself,
              <br />
              <span className="text-gray-700">With Our Tools.</span>
            </h1>
            <p className="text-gray-600 text-lg sm:text-xl max-w-2xl mx-auto leading-relaxed">
              Create your account and get every AutoBNBs host tool for your properties, billed monthly.
            </p>
          </AnimatedSection>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 pb-24">
        <AnimatedSection delay={100}>
          <SignupForm initialProperties={initialProperties} guestRepliesLive={await guestRepliesAvailable()} />
        </AnimatedSection>
      </div>
    </div>
  );
}
