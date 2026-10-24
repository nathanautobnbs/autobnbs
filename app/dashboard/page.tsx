import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AcceptTermsForm from "@/components/auth/AcceptTermsForm";
import AuthShell from "@/components/auth/AuthShell";
import Dashboard from "@/components/dashboard/Dashboard";
import { hasAcceptedCurrentTerms } from "@/lib/accounts/terms";
import { isEntitled } from "@/lib/billing/status";
import { getSignedInUser, serverSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Host Tools Dashboard",
  description: "AutoBNBs Host Tools — manage your properties, cleaning, listings and more.",
  robots: {
    index: false,
    follow: false,
  },
};

// The middleware already sends logged-out visitors to /login; this is the
// same check where the page is rendered. Hosts without a subscription in
// good standing go to /subscribe.
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: { section?: string; subscribed?: string };
}) {
  const user = await getSignedInUser();
  if (!user) redirect("/login?next=/dashboard");

  const { data: profile, error } = await serverSupabase()
    .from("profiles")
    .select("subscription_status, property_limit, terms_version")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load your account: ${error.message}`);

  // Hosts agree to the current terms before anything else, including
  // choosing a plan.
  if (profile && !hasAcceptedCurrentTerms(profile)) {
    const updated = profile.terms_version !== null;
    return (
      <AuthShell
        eyebrow="Host Tools"
        title={updated ? "Our Terms Have Changed" : "Before You Continue"}
        intro={
          updated
            ? "We've updated our Terms of Service and Privacy Policy. Please read and agree to them to keep using Host Tools."
            : "Please read and agree to our Terms of Service and Privacy Policy to use Host Tools."
        }
      >
        <AcceptTermsForm />
      </AuthShell>
    );
  }
  if (!profile || !isEntitled(profile.subscription_status)) redirect("/subscribe");

  return (
    <Dashboard
      propertyLimit={profile.property_limit}
      initialSection={searchParams.section}
      subscribed={searchParams.subscribed === "1"}
    />
  );
}
