"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ExternalLink, RefreshCw } from "lucide-react";
import type { AdminCustomer, AdminStatus } from "@/lib/billing/adminOverview";
import { formatPrice } from "@/lib/billing/plans";

const STATUS: Record<AdminStatus, { label: string; className: string }> = {
  active: { label: "Active", className: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  past_due: { label: "Past due", className: "bg-red-50 text-red-800 border-red-200" },
  cancelling: { label: "Cancelling", className: "bg-amber-50 text-amber-800 border-amber-200" },
  cancelled: { label: "Cancelled", className: "bg-gray-100 text-gray-700 border-gray-200" },
  none: { label: "No plan", className: "bg-gray-100 text-gray-700 border-gray-200" },
};

const FILTERS: { id: AdminStatus | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "past_due", label: "Past due" },
  { id: "cancelling", label: "Cancelling" },
  { id: "cancelled", label: "Cancelled" },
];

type SortKey = "name" | "status" | "properties" | "monthly" | "founding" | "signedUpAt" | "nextBillingDate" | "paymentDueBy";

const COLUMNS: { key: SortKey; label: string; numeric?: boolean }[] = [
  { key: "name", label: "Customer" },
  { key: "status", label: "Status" },
  { key: "properties", label: "Properties", numeric: true },
  { key: "monthly", label: "Monthly", numeric: true },
  { key: "founding", label: "Founding" },
  { key: "signedUpAt", label: "Signed up" },
  { key: "nextBillingDate", label: "Next billing" },
  { key: "paymentDueBy", label: "Pay by" },
];

const STATUS_ORDER: Record<AdminStatus, number> = { past_due: 0, cancelling: 1, active: 2, cancelled: 3, none: 4 };

// Dates in New Zealand time: "8 Nov 2026".
const nzDate = (value: string | null) =>
  value
    ? new Date(value.length === 10 ? `${value}T12:00:00+13:00` : value).toLocaleDateString("en-NZ", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Pacific/Auckland",
      })
    : "—";

function sortValue(c: AdminCustomer, key: SortKey): string | number {
  switch (key) {
    case "name":
      return (c.name || c.email).toLowerCase();
    case "status":
      return STATUS_ORDER[c.status];
    case "founding":
      return c.founding ? 0 : 1;
    case "monthly":
      return c.monthly ?? -1;
    case "properties":
      return c.properties;
    default:
      // Dates: missing ones last.
      return c[key] ?? "9999";
  }
}

export default function AdminOverviewTable({ customers, generatedAt }: { customers: AdminCustomer[]; generatedAt: string }) {
  const [filter, setFilter] = useState<AdminStatus | "all">("all");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "status", desc: false });

  // After Refresh, drop ?refresh=1 so reloading uses the cache again.
  useEffect(() => {
    if (window.location.search.includes("refresh=")) window.history.replaceState(null, "", "/admin");
  }, []);

  const counts = useMemo(() => {
    const n: Record<string, number> = { all: customers.length };
    for (const c of customers) n[c.status] = (n[c.status] ?? 0) + 1;
    return n;
  }, [customers]);

  const rows = useMemo(() => {
    const shown = filter === "all" ? customers : customers.filter((c) => c.status === filter);
    return [...shown].sort((a, b) => {
      const x = sortValue(a, sort.key);
      const y = sortValue(b, sort.key);
      const order = x < y ? -1 : x > y ? 1 : 0;
      return (sort.desc ? -order : order) || a.email.localeCompare(b.email);
    });
  }, [customers, filter, sort]);

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={`min-h-11 rounded-full border px-4 text-sm font-display font-semibold transition-colors ${
                filter === f.id ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-700 border-gray-200 hover:border-gray-400"
              }`}
            >
              {f.label} <span className={filter === f.id ? "text-gray-300" : "text-gray-400"}>{counts[f.id] ?? 0}</span>
            </button>
          ))}
        </div>
        <p className="flex items-center gap-2 text-xs text-gray-500">
          Updated{" "}
          {new Date(generatedAt).toLocaleTimeString("en-NZ", { hour: "numeric", minute: "2-digit", timeZone: "Pacific/Auckland" })}
          <a href="/admin?refresh=1" className="inline-flex items-center gap-1 min-h-11 px-2 font-display font-semibold text-gray-900 hover:underline">
            <RefreshCw size={13} /> Refresh
          </a>
        </p>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-gray-200">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left">
            <tr>
              {COLUMNS.map((col) => {
                const active = sort.key === col.key;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={active ? (sort.desc ? "descending" : "ascending") : "none"}
                    className={`px-4 py-2 whitespace-nowrap ${col.numeric ? "text-right" : ""}`}
                  >
                    <button
                      onClick={() => setSort({ key: col.key, desc: active ? !sort.desc : false })}
                      className="inline-flex items-center gap-1 min-h-11 font-display font-semibold text-xs text-gray-600 hover:text-gray-900"
                    >
                      {col.label}
                      {active && (sort.desc ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={COLUMNS.length} className="px-4 py-10 text-center text-gray-500">
                  No customers here.
                </td>
              </tr>
            )}
            {rows.map((c) => (
              <tr key={c.userId} className={`border-t border-gray-100 ${c.status === "past_due" ? "bg-red-50/70" : ""}`}>
                <td className="px-4 py-3 min-w-[14rem]">
                  {c.stripeUrl ? (
                    <a
                      href={c.stripeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group inline-flex items-start gap-1.5 hover:underline"
                      title="Open in the Stripe dashboard"
                    >
                      <span>
                        <span className="block font-semibold text-gray-900">{c.name || "(no name)"}</span>
                        <span className="block text-xs text-gray-500">{c.email}</span>
                      </span>
                      <ExternalLink size={12} className="mt-1 shrink-0 text-gray-400 group-hover:text-gray-900" />
                    </a>
                  ) : (
                    <>
                      <span className="block font-semibold text-gray-900">{c.name || "(no name)"}</span>
                      <span className="block text-xs text-gray-500">{c.email}</span>
                    </>
                  )}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-display font-semibold ${STATUS[c.status].className}`}>
                    {STATUS[c.status].label}
                    {c.unpaid && " (unpaid)"}
                  </span>
                  {c.endsOn && <span className="block text-xs text-gray-500 mt-1">Ends {nzDate(c.endsOn)}</span>}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  {c.properties}
                  {c.slots !== null && <span className="text-gray-400"> / {c.slots}</span>}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">{c.monthly === null ? "—" : formatPrice(c.monthly)}</td>
                <td className="px-4 py-3 whitespace-nowrap">{c.founding ? "Yes" : "No"}</td>
                <td className="px-4 py-3 whitespace-nowrap">{nzDate(c.signedUpAt)}</td>
                <td className="px-4 py-3 whitespace-nowrap">{nzDate(c.nextBillingDate)}</td>
                <td className={`px-4 py-3 whitespace-nowrap ${c.paymentDueBy ? "font-semibold text-red-800" : ""}`}>
                  {nzDate(c.paymentDueBy)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-gray-500">
        Monthly is what each plan charges at its quantity, after the founding discount, before GST. Properties: added / paid for.
        Click a customer to open them in Stripe.
      </p>
    </section>
  );
}
