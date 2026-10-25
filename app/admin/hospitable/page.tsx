import type { Metadata } from "next";
import { notFound } from "next/navigation";
import HospitableAdmin from "@/components/admin/HospitableAdmin";
import { isAdmin } from "@/lib/admin";
import { getSignedInUser } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Hospitable properties",
  robots: { index: false, follow: false },
};

// Admin only (ADMIN_EMAILS): link each Hospitable property to the host who
// owns it. Anyone else gets a 404.
export default async function HospitableAdminPage() {
  if (!isAdmin(await getSignedInUser())) notFound();
  return (
    <div className="bg-white">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-32 pb-24">
        <span className="inline-block text-gray-500 font-display font-semibold text-xs uppercase tracking-widest mb-2">
          Admin
        </span>
        <h1 className="font-display font-extrabold text-3xl text-gray-900 mb-2">Hospitable properties</h1>
        <p className="text-gray-600 text-sm mb-8 max-w-2xl">
          Link each property AutoBNBs co-hosts in Hospitable to the host who owns it and their matching Cleaning
          Scheduler property. Hosts only see guests from their own linked properties.
        </p>
        <HospitableAdmin />
      </div>
    </div>
  );
}
