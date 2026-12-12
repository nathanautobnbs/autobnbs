import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import NewsletterAdmin from "@/components/admin/NewsletterAdmin";
import { ADMIN_2FA_SETUP_PATH, adminAccess, isAdmin } from "@/lib/admin";
import { getSignedInUser } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  if (!isAdmin(await getSignedInUser())) return {};
  return { title: "Newsletter — Admin", robots: { index: false, follow: false } };
}

export const dynamic = "force-dynamic";

// Admin only (ADMIN_EMAILS, with two-step verification): write, preview,
// publish and unpublish newsletter issues. Anyone else gets a 404.
export default async function AdminNewsletterPage() {
  const access = await adminAccess(await getSignedInUser());
  if (access === "setup_2fa") redirect(ADMIN_2FA_SETUP_PATH);
  if (access === "no") notFound();

  return (
    <div className="bg-gray-50">
      <div className="mx-auto max-w-7xl px-4 pb-24 pt-28 sm:px-6 lg:px-8 lg:pt-32">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="mb-2 inline-block font-display text-xs font-semibold uppercase tracking-widest text-gray-500">Admin</span>
            <h1 className="font-display text-3xl font-extrabold text-gray-900">Newsletter</h1>
          </div>
          <div className="flex flex-wrap gap-4 text-sm font-display font-semibold text-gray-900">
            <Link href="/newsletter" className="hover:underline">
              Public archive →
            </Link>
            <Link href="/admin" className="hover:underline">
              ← Host Tools overview
            </Link>
          </div>
        </div>
        <NewsletterAdmin />
      </div>
    </div>
  );
}
