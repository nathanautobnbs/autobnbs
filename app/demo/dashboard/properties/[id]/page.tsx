import type { Metadata } from "next";
import { notFound } from "next/navigation";
import DemoDashboard from "@/components/demo/DemoDashboard";

export const metadata: Metadata = {
  title: "Host Tools Demo",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

// The demo's /dashboard/properties/<id> (see ../../page.tsx).
export default function DemoPropertyPage({ params }: { params: { id: string } }) {
  if (process.env.NODE_ENV !== "development" && process.env.ENABLE_DEMO_DASHBOARD !== "1") notFound();
  return <DemoDashboard initialSection="profile" propertyId={decodeURIComponent(params.id)} />;
}
