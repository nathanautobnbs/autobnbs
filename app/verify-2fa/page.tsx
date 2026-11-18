import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";
import MfaCodeForm from "@/components/auth/MfaCodeForm";
import { safeNext } from "@/lib/supabase/redirects";
import { serverSupabase } from "@/lib/supabase/server";
import { publicSupabaseConfig } from "@/lib/supabase/config";

export const metadata: Metadata = {
  title: "Two-step verification",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

// Where the middleware sends a session that has two-step verification on
// but hasn't entered its code yet (e.g. a password login in another tab, or
// an older session). Signed out: the login page. Already verified: onwards.
export default async function VerifyTwoStepPage({ searchParams }: { searchParams: { next?: string } }) {
  const next = safeNext(searchParams.next);
  if (!publicSupabaseConfig()) redirect("/login");
  const supabase = serverSupabase();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims.sub) redirect(`/login?next=${encodeURIComponent(next)}`);
  const { data: level } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (level?.currentLevel === "aal2" || level?.nextLevel !== "aal2") redirect(next);
  return (
    <AuthShell eyebrow="Host Tools" title="Two-step verification" intro="One more step to keep your account safe.">
      <div className="glass-card rounded-2xl p-8">
        <MfaCodeForm next={next} />
      </div>
    </AuthShell>
  );
}
