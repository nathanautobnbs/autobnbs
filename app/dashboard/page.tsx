import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Dashboard from "@/components/dashboard/Dashboard";
import { getSignedInUser } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Host Tools Dashboard",
  description: "AutoBNBs Host Tools — manage your properties, cleaning, listings and more.",
  robots: {
    index: false,
    follow: false,
  },
};

// The middleware already sends logged-out visitors to /login; this is the
// same check where the page is rendered.
export default async function DashboardPage() {
  if (!(await getSignedInUser())) redirect("/login?next=/dashboard");
  return <Dashboard />;
}
