import type { Metadata } from "next";
import AuthShell from "@/components/auth/AuthShell";
import LoginForm from "@/components/auth/LoginForm";
import { safeNext } from "@/lib/supabase/redirects";

export const metadata: Metadata = {
  title: "Log In",
  description: "Log in to your AutoBNBs Host Tools dashboard.",
  robots: { index: false, follow: false },
};

// /login?next=/dashboard returns there afterwards; /auth/callback sends
// people back here with ?error= when a link doesn't work. ?deleted=1:
// straight after deleting an account (Account settings).
// ?email=partial: see below.
export default function LoginPage({
  searchParams,
}: {
  searchParams: { next?: string; error?: string; deleted?: string; email?: string };
}) {
  // ?email=partial: the first of the two email-change links was opened on a
  // device that isn't logged in (see /auth/callback).
  const notice =
    searchParams.deleted === "1"
      ? "Your account has been deleted. Thanks for using Host Tools."
      : searchParams.email === "partial"
        ? "That link is confirmed. To finish changing your email, open the link we sent to your other email address."
        : "";
  return (
    <AuthShell eyebrow="Host Tools" title="Welcome Back" intro="Log in to manage your properties, cleaners and listings.">
      <LoginForm
        next={safeNext(searchParams.next)}
        initialError={searchParams.error?.slice(0, 300) ?? ""}
        initialNotice={notice}
      />
    </AuthShell>
  );
}
