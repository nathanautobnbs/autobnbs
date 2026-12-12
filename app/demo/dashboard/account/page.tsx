import type { Metadata } from "next";
import { notFound } from "next/navigation";
import DemoDashboard from "@/components/demo/DemoDashboard";

export const metadata: Metadata = {
  title: "Host Tools Demo",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

// The demo's /dashboard/account (see ../page.tsx).
export default function DemoAccountPage() {
  if (process.env.NODE_ENV !== "development" && process.env.ENABLE_DEMO_DASHBOARD !== "1") notFound();
  return <DemoDashboard initialSection="account" />;
}
