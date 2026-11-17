import type { Metadata } from "next";
import { notFound } from "next/navigation";
import DemoDashboard from "@/components/demo/DemoDashboard";

export const metadata: Metadata = {
  title: "Host Tools Demo",
  robots: { index: false, follow: false },
};

// The dashboard with a made-up host account (lib/demo), for taking the
// marketing screenshots (scripts/screenshots). Only in development, or
// with ENABLE_DEMO_DASHBOARD=1; everywhere else it doesn't exist. Its
// addresses mirror the real dashboard's under /demo/dashboard
// (lib/dashboardPath), so it never links into a real account.
export const dynamic = "force-dynamic";

export default function DemoDashboardPage({ searchParams }: { searchParams: { section?: string; property?: string } }) {
  if (process.env.NODE_ENV !== "development" && process.env.ENABLE_DEMO_DASHBOARD !== "1") notFound();
  return <DemoDashboard initialSection={searchParams.section} propertyId={searchParams.property} />;
}
