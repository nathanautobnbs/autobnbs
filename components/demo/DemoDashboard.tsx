"use client";

// Must come first: swaps in the demo account before the dashboard loads.
import "@/lib/demo/install";
import Dashboard from "@/components/dashboard/Dashboard";

export default function DemoDashboard({ initialSection, propertyId }: { initialSection?: string; propertyId?: string }) {
  return <Dashboard propertyLimit={3} initialSection={initialSection} initialPropertyId={propertyId} />;
}
