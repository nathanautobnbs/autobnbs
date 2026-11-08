import type { Metadata } from "next";
import DashboardRoute from "@/components/dashboard/DashboardRoute";

export const metadata: Metadata = {
  title: "Host Tools Dashboard",
  description: "AutoBNBs Host Tools — manage your properties, cleaning, listings and more.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function DashboardPage({ searchParams }: { searchParams: { section?: string; subscribed?: string; property?: string; payment?: string } }) {
  return <DashboardRoute path="/dashboard" section={searchParams.section}
      propertyId={searchParams.property}
      subscribed={searchParams.subscribed === "1"}
      cardDeclined={searchParams.payment === "declined"} />;
}
