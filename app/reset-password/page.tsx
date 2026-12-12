import type { Metadata } from "next";
import AuthShell from "@/components/auth/AuthShell";
import ResetPasswordForm from "@/components/auth/ResetPasswordForm";

export const metadata: Metadata = {
  title: "Choose a New Password",
  description: "Choose a new password for your AutoBNBs Host Tools account.",
  robots: { index: false, follow: false },
};

export default function ResetPasswordPage() {
  return (
    <AuthShell eyebrow="Host Tools" title="Choose a New Password" intro="Pick something you haven't used before.">
      <ResetPasswordForm />
    </AuthShell>
  );
}
