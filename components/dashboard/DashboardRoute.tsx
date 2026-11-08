import { redirect } from "next/navigation";
import AcceptTermsForm from "@/components/auth/AcceptTermsForm";
import AuthShell from "@/components/auth/AuthShell";
import Dashboard from "@/components/dashboard/Dashboard";
import { hasAcceptedCurrentTerms } from "@/lib/accounts/terms";
import { isEntitled } from "@/lib/billing/status";
import { getSignedInUser, serverSupabase } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The dashboard for /dashboard, /dashboard/account and
// /dashboard/properties/<id> (`path`).
// The middleware already sends logged-out visitors to /login; this is the
// same check where the page is rendered. Hosts without a subscription in
// good standing go to /subscribe.
export default async function DashboardRoute({
  path,
  section,
  propertyId,
  subscribed,
  cardDeclined,
}: {
  path: string;
  section?: string;
  // A property to select (and, with section "profile", show).
  propertyId?: string;
  subscribed?: boolean;
  // ?payment=declined: back from updating the card, and the overdue payment
  // was declined again (app/dashboard/update-card).
  cardDeclined?: boolean;
}) {
  const user = await getSignedInUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(path)}`);

  const { data: profile, error } = await serverSupabase()
    .from("profiles")
    .select("subscription_status, property_limit, terms_version, payment_due_by")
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
      initialSection={section}
      initialPropertyId={propertyId && UUID_RE.test(propertyId) ? propertyId : undefined}
      subscribed={subscribed}
      cardDeclined={cardDeclined}
      paymentDueBy={profile.subscription_status === "past_due" ? (profile.payment_due_by ?? null) : undefined}
    />
  );
}
