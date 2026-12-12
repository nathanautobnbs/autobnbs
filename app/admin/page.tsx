import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import AdminOverviewTable from "@/components/admin/AdminOverview";
import { ADMIN_2FA_SETUP_PATH, adminAccess, isAdmin } from "@/lib/admin";
import { adminOverview } from "@/lib/billing/adminOverview";
import { formatPrice } from "@/lib/billing/plans";
import { hostEmailProblems } from "@/lib/email/notices";
import { failingSyncs } from "@/lib/cleaning/server/syncAdmin";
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
  // Admins must use two-step verification: set it up first.
  const access = await adminAccess(await getSignedInUser());
  if (access === "setup_2fa") redirect(ADMIN_2FA_SETUP_PATH);
  if (access === "no") notFound();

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
          <div className="flex flex-wrap gap-4">
            <Link href="/admin/newsletter" className="text-sm font-display font-semibold text-gray-900 hover:underline">
              Newsletter →
            </Link>
            <Link href="/admin/hospitable" className="text-sm font-display font-semibold text-gray-900 hover:underline">
              Hospitable properties →
            </Link>
          </div>
        </div>
        {body}
      </div>
    </div>
  );

  const problems = await hostEmailProblems().catch((err) => {
    console.error("Admin: loading email problems failed:", err);
    return null;
  });
  const failing = await failingSyncs().catch((err) => {
    console.error("Admin: loading failing calendar syncs failed:", err);
    return null;
  });
  const emailProblems = (
    <>
      <FailingSyncs rows={failing} />
      <HostEmailProblems problems={problems} />
    </>
  );

  if (!isStripeConfigured()) {
    return shell(
      <>
        <p className="text-sm text-gray-600">Stripe isn&apos;t set up, so there&apos;s nothing to show.</p>
        {emailProblems}
      </>
    );
  }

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
      {emailProblems}
    </>
  );
}

// Hosts' own addresses that bounced or marked us as spam (from Resend's
// webhook, /api/resend/webhook). They're missing payment and security emails.
function HostEmailProblems({ problems }: { problems: Awaited<ReturnType<typeof hostEmailProblems>> | null }) {
  const when = (iso: string) =>
    new Date(iso).toLocaleString("en-NZ", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Pacific/Auckland" });
  return (
    <section className="mt-10">
      <h2 className="font-display font-bold text-lg text-gray-900">Undeliverable host emails</h2>
      <p className="text-sm text-gray-500 mt-0.5">Emails to hosts that bounced or were marked as spam. Contact them another way.</p>
      {problems === null ? (
        <p className="mt-3 text-sm text-red-700">Couldn&apos;t load these (has supabase/emails.sql been run?).</p>
      ) : problems.length === 0 ? (
        <p className="mt-3 text-sm text-gray-600">None.</p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-2xl border border-gray-200">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs text-gray-500">
              <tr>
                <th className="px-4 py-2 font-semibold">When</th>
                <th className="px-4 py-2 font-semibold">Address</th>
                <th className="px-4 py-2 font-semibold">Problem</th>
                <th className="px-4 py-2 font-semibold">Email</th>
                <th className="px-4 py-2 font-semibold">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {problems.map((p, i) => (
                <tr key={`${p.to}-${p.at}-${i}`}>
                  <td className="px-4 py-2 whitespace-nowrap">{when(p.at)}</td>
                  <td className="px-4 py-2">{p.to}</td>
                  <td className="px-4 py-2">{p.status === "complained" ? "Marked as spam" : "Bounced"}</td>
                  <td className="px-4 py-2 text-gray-600">{p.kind}</td>
                  <td className="px-4 py-2 text-gray-600">{p.error ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const ERROR_TYPES: Record<string, string> = {
  link_invalid: "Link invalid or reset",
  unreachable: "Calendar site unreachable",
  not_calendar: "Not a calendar",
  empty: "Came back empty",
  other: "Other",
};

function FailingSyncs({ rows }: { rows: Awaited<ReturnType<typeof failingSyncs>> | null }) {
  const when = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString("en-NZ", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Pacific/Auckland" }) : "Never";
  return (
    <section className="mt-10">
      <h2 className="font-display font-bold text-lg text-gray-900">Calendar syncs failing</h2>
      <p className="text-sm text-gray-500 mt-0.5">
        Properties whose calendar hasn&apos;t synced (3 failures in a row, or nothing for 12 hours). The host has been emailed the steps to paste a fresh link.
      </p>
      {rows === null ? (
        <p className="mt-3 text-sm text-red-700">Couldn&apos;t load these (has supabase/sync_health.sql been run?).</p>
      ) : rows.length === 0 ? (
        <p className="mt-3 text-sm text-gray-600">None.</p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-2xl border border-gray-200">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs text-gray-500">
              <tr>
                <th className="px-4 py-2 font-semibold">Property</th>
                <th className="px-4 py-2 font-semibold">Host</th>
                <th className="px-4 py-2 font-semibold">Problem</th>
                <th className="px-4 py-2 font-semibold">Fails in a row</th>
                <th className="px-4 py-2 font-semibold">Last good sync</th>
                <th className="px-4 py-2 font-semibold">Host told</th>
                <th className="px-4 py-2 font-semibold">Last error</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((r) => (
                <tr key={r.propertyId}>
                  <td className="px-4 py-2">{r.propertyName}</td>
                  <td className="px-4 py-2">{r.hostEmail}</td>
                  <td className="px-4 py-2 whitespace-nowrap">{r.errorType ? ERROR_TYPES[r.errorType] ?? r.errorType : ""}</td>
                  <td className="px-4 py-2">{r.failsInARow}</td>
                  <td className="px-4 py-2 whitespace-nowrap">{when(r.lastSyncedAt)}</td>
                  <td className="px-4 py-2 whitespace-nowrap">{r.alertedAt ? when(r.alertedAt) : "Not yet"}</td>
                  <td className="px-4 py-2 text-gray-600">{r.lastError ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
