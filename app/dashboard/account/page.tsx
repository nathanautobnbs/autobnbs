import type { Metadata } from "next";
import DashboardRoute from "@/components/dashboard/DashboardRoute";

export const metadata: Metadata = {
  title: "Account Settings",
  description: "Your AutoBNBs Host Tools account: details, email, password, email settings and deleting your account.",
  robots: { index: false, follow: false },
};

// The dashboard, opened on Account. ?email= comes from /auth/callback after
// an email-change link (AccountSettings reads it).
export default function AccountPage() {
  return <DashboardRoute path="/dashboard/account" section="account" />;
}
