import type { Metadata } from "next";
import DashboardRoute from "@/components/dashboard/DashboardRoute";

export const metadata: Metadata = {
  title: "Property",
  description: "One property in AutoBNBs Host Tools: its calendar, cleans, guests, listing, photos and videos.",
  robots: { index: false, follow: false },
};

// The dashboard, opened on one property's profile (and with it selected
// in the property switcher). An id that isn't one of the host's
// properties opens the property list.
export default function PropertyProfilePage({ params }: { params: { id: string } }) {
  return <DashboardRoute path={`/dashboard/properties/${params.id}`} section="profile" propertyId={params.id} />;
}
