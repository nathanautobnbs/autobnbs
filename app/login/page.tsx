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
// people back here with ?error= when a link doesn't work.
export default function LoginPage({ searchParams }: { searchParams: { next?: string; error?: string } }) {
  return (
    <AuthShell eyebrow="Host Tools" title="Welcome Back" intro="Log in to manage your properties, cleaners and listings.">
      <LoginForm next={safeNext(searchParams.next)} initialError={searchParams.error?.slice(0, 300) ?? ""} />
    </AuthShell>
  );
}
