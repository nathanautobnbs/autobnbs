import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import AdminOverviewTable from "@/components/admin/AdminOverview";
import { isAdmin } from "@/lib/admin";
import { adminOverview } from "@/lib/billing/adminOverview";
import { formatPrice } from "@/lib/billing/plans";
import { isStripeConfigured } from "@/lib/stripe/server";
import { getSignedInUser } from "@/lib/supabase/server";

// Non-admins get the site's default title, as on any page that doesn't exist.
export async function generateMetadata(): Promise<Metadata> {
  if (!isAdmin(await getSignedInUser())) return {};
  return { title: "Admin", robots: { index: false, follow: false } };
}

export const dynamic = "force-dynamic";

// Admin only (ADMIN_EMAILS): subscribers, revenue and every customer's
// plan. Anyone else, logged in or not, gets a 404.
export default async function AdminPage({ searchParams }: { searchParams: { refresh?: string } }) {
  if (!isAdmin(await getSignedInUser())) notFound();

  const shell = (body: React.ReactNode) => (
    <div className="bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-32 pb-24">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <span className="inline-block text-gray-500 font-display font-semibold text-xs uppercase tracking-widest mb-2">
              Admin
            </span>
            <h1 className="font-display font-extrabold text-3xl text-gray-900">Host Tools overview</h1>
          </div>
          <Link href="/admin/hospitable" className="text-sm font-display font-semibold text-gray-900 hover:underline">
            Hospitable properties →
          </Link>
        </div>
        {body}
      </div>
    </div>
  );

  if (!isStripeConfigured()) return shell(<p className="text-sm text-gray-600">Stripe isn&apos;t set up, so there&apos;s nothing to show.</p>);

  let data;
  try {
    data = await adminOverview(searchParams.refresh === "1");
  } catch (err) {
    console.error("Admin overview failed:", err);
    return shell(<p className="text-sm text-red-700">Couldn&apos;t load the overview: {err instanceof Error ? err.message : "unknown error"}</p>);
  }
  const s = data.summary;
  const cards: { label: string; value: string; note?: string; alert?: boolean }[] = [
    { label: "Active subscribers", value: String(s.activeSubscribers), note: "With access now, incl. cancelling" },
    { label: "Properties", value: String(s.totalProperties), note: `${s.paidSlots} paid for` },
    { label: "MRR", value: formatPrice(s.mrr), note: "Excl. GST: active, cancelling and past due" },
    { label: "Founding members", value: String(s.foundingMembers) },
    { label: "Past due", value: String(s.pastDue), alert: s.pastDue > 0 },
    { label: "Cancelling", value: String(s.cancelling), note: "Ends at the period end" },
  ];

  return shell(
    <>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-8">
        {cards.map((c) => (
          <div
            key={c.label}
            className={`rounded-2xl border p-4 ${c.alert ? "border-red-200 bg-red-50" : "border-gray-200 bg-white"}`}
          >
            <p className={`text-xs font-display font-semibold ${c.alert ? "text-red-800" : "text-gray-500"}`}>{c.label}</p>
            <p className={`mt-1 font-display font-extrabold text-2xl ${c.alert ? "text-red-800" : "text-gray-900"}`}>{c.value}</p>
            {c.note && <p className="mt-0.5 text-xs text-gray-500">{c.note}</p>}
          </div>
        ))}
      </div>
      <AdminOverviewTable customers={data.customers} generatedAt={data.generatedAt} />
    </>
  );
}
