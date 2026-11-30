import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AnimatedSection from "@/components/ui/AnimatedSection";
import DeleteAccountSection from "@/components/subscribe/DeleteAccountSection";
import SubscribeForm from "@/components/subscribe/SubscribeForm";
import { guestRepliesAvailable } from "@/lib/guest-replies/availability";
import { HOST_TOOLS_PLAN, clampProperties } from "@/lib/billing/plans";
import { isEntitled } from "@/lib/billing/status";
import { getSignedInUser, serverSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Choose Your Host Tools Plan",
  description: "Choose how many properties your AutoBNBs Host Tools plan covers.",
  robots: {
    index: false,
    follow: false,
  },
};

// After signing up (and whenever a logged-in host has no subscription in
// good standing): pick the number of properties, then pay with Stripe
// Checkout. ?properties= preselects a number; ?checkout=cancelled|pending
// comes back from Checkout. Also where these hosts can delete their
// account, as the dashboard (Account settings) is closed to them.
export default async function SubscribePage({
  searchParams,
}: {
  searchParams: { properties?: string; checkout?: string };
}) {
  const user = await getSignedInUser();
  if (!user) redirect("/login?next=/subscribe");

  const supabase = serverSupabase();
  const [{ data: profile, error }, { count }] = await Promise.all([
    supabase.from("profiles").select("name, subscription_status, property_limit").eq("id", user.id).maybeSingle(),
    supabase.from("properties").select("id", { count: "exact", head: true }),
  ]);
  if (error) throw new Error(`Couldn't load your account: ${error.message}`);
  if (profile && isEntitled(profile.subscription_status)) redirect("/dashboard");

  // Properties already saved (someone resubscribing) set the minimum.
  const saved = count ?? 0;
  const wanted = Number(searchParams.properties) || profile?.property_limit || HOST_TOOLS_PLAN.minProperties;
  const checkout = searchParams.checkout === "cancelled" || searchParams.checkout === "pending" ? searchParams.checkout : null;
  const returning = profile?.subscription_status === "cancelled" || profile?.subscription_status === "unpaid";

  return (
    <div className="bg-white">
      <div className="relative pt-32 pb-20 overflow-hidden bg-gold-600">
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <AnimatedSection>
            <span className="inline-block text-gray-700 font-display font-semibold text-sm uppercase tracking-widest mb-4">
              {HOST_TOOLS_PLAN.name}
            </span>
            <h1 className="font-display font-extrabold text-5xl sm:text-6xl text-gray-900 mb-6 tracking-tight">
              {returning ? "Welcome Back." : "Choose Your Plan."}
            </h1>
            <p className="text-gray-600 text-lg sm:text-xl max-w-2xl mx-auto leading-relaxed">
              {returning
                ? "Your subscription has ended. Pick how many properties to cover to start it again."
                : "Pick how many properties to cover. You can change it anytime from your dashboard."}
            </p>
          </AnimatedSection>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 pb-24">
        <AnimatedSection delay={100}>
          <SubscribeForm
            initialProperties={clampProperties(Math.max(wanted, saved))}
            minProperties={Math.max(HOST_TOOLS_PLAN.minProperties, saved)}
            checkout={checkout}
            email={user.email}
            guestRepliesLive={await guestRepliesAvailable()}
          />
        </AnimatedSection>
        <div className="mt-16">
          {/* Anyone who has had a subscription may still have one renewing
              in Stripe (e.g. unpaid); deleting asks them to cancel it. */}
          <DeleteAccountSection canCancel={!!profile && profile.subscription_status !== "none"} />
        </div>
      </div>
    </div>
  );
}
