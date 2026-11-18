import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import HospitableAdmin from "@/components/admin/HospitableAdmin";
import { ADMIN_2FA_SETUP_PATH, adminAccess, isAdmin } from "@/lib/admin";
import { getSignedInUser } from "@/lib/supabase/server";

// Non-admins get the site's default title, as on any page that doesn't exist.
export async function generateMetadata(): Promise<Metadata> {
  if (!isAdmin(await getSignedInUser())) return {};
  return { title: "Hospitable properties", robots: { index: false, follow: false } };
}

// Admin only (ADMIN_EMAILS): link each Hospitable property to the host who
// owns it. Anyone else gets a 404.
export default async function HospitableAdminPage() {
  // Admins must use two-step verification: set it up first.
  const access = await adminAccess(await getSignedInUser());
  if (access === "setup_2fa") redirect(ADMIN_2FA_SETUP_PATH);
  if (access === "no") notFound();
  return (
    <div className="bg-white">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-32 pb-24">
        <Link
          href="/admin"
          className="inline-block text-gray-500 hover:text-gray-900 font-display font-semibold text-xs uppercase tracking-widest mb-2"
        >
          ← Admin overview
        </Link>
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
