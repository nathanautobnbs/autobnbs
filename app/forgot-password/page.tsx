import type { Metadata } from "next";
import AuthShell from "@/components/auth/AuthShell";
import ForgotPasswordForm from "@/components/auth/ForgotPasswordForm";

export const metadata: Metadata = {
  title: "Forgot Password",
  description: "Reset the password for your AutoBNBs Host Tools account.",
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage({ searchParams }: { searchParams: { error?: string | string[] } }) {
  // Set by /auth/callback when a reset link has expired or was already used.
  const linkError = typeof searchParams.error === "string" ? searchParams.error : "";
  return (
    <AuthShell
      eyebrow="Host Tools"
      title="Forgot Your Password?"
      intro="Enter your email and we'll send you a link to choose a new one."
    >
      <ForgotPasswordForm initialError={linkError} />
    </AuthShell>
  );
}
