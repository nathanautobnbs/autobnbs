"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, AlertTriangle, Link2, Loader2, RefreshCw, Unlink } from "lucide-react";
import type { AdminHospitableData } from "@/lib/guest-replies/types";

const button =
  "inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-display font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed";
const select =
  "w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:border-gray-900 focus:outline-none";

async function call<T>(init?: RequestInit): Promise<T> {
  const res = await fetch("/api/admin/hospitable", {
    ...init,
    headers: { "Content-Type": "application/json" },
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error || `Failed (${res.status}).`);
  return json as T;
}

export default function HospitableAdmin() {
  const [data, setData] = useState<AdminHospitableData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await call<AdminHospitableData>());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (key: string, body: Record<string, unknown>, done?: (result: unknown) => string) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const result = await call<unknown>({ method: "POST", body: JSON.stringify(body) });
      if (done) setNotice(done(result));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(null);
    }
  };

  if (!data) {
    return error ? (
      <p className="text-sm text-red-700 flex items-center gap-1.5">
        <AlertCircle size={14} /> {error}
      </p>
    ) : (
      <p className="text-sm text-gray-500 flex items-center gap-1.5">
        <Loader2 size={14} className="animate-spin" /> Loading Hospitable properties…
      </p>
    );
  }

  return (
    <div className="space-y-5">
      <div
        className={`rounded-2xl border px-5 py-4 text-sm ${
          data.sendingEnabled ? "border-red-200 bg-red-50 text-red-900" : "border-gray-200 bg-white text-gray-700"
        }`}
      >
        {data.sendingEnabled ? (
          <>
            <strong>Live:</strong> replies are sent to real guests (HOSPITABLE_SEND_MESSAGES=true).
          </>
        ) : (
          <>
            <strong>Test mode:</strong> replies are recorded in the inbox but never sent to guests. Set
            HOSPITABLE_SEND_MESSAGES=true to go live.
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-500">
          {data.hospitableProperties.length} Hospitable {data.hospitableProperties.length === 1 ? "property" : "properties"},{" "}
          {data.links.length} linked
        </p>
        <button
          onClick={() =>
            run("sync", { action: "sync" }, (r) => {
              const { reservations, skipped, errors } = r as { reservations: number; skipped: number; errors: number };
              return `Synced ${reservations} conversations (${skipped} without recent messages skipped${errors ? `, ${errors} failed` : ""}).`;
            })
          }
          disabled={!!busy || data.links.length === 0}
          className={`${button} bg-gray-900 text-white hover:bg-gray-800`}
        >
          {busy === "sync" ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Sync now
        </button>
      </div>

      {notice && <p className="text-sm text-emerald-700">{notice}</p>}
      {error && (
        <p className="text-sm text-red-700 flex items-center gap-1.5">
          <AlertCircle size={14} /> {error}
        </p>
      )}

      {data.toUnlink.length > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5">
          <h2 className="font-display font-bold text-gray-900 flex items-center gap-2">
            <AlertTriangle size={16} /> To unlink ({data.toUnlink.length})
          </h2>
          <p className="text-sm text-gray-700 mt-1 mb-4">
            These hosts&apos; subscriptions have ended, so the AI has stopped answering their guests. Remove us as
            co-host on each listing in Airbnb, then unlink it here.
          </p>
          <ul className="divide-y divide-amber-200">
            {data.toUnlink.map((u) => (
              <li key={u.hospitablePropertyId} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm min-w-0">
                  <p className="font-semibold text-gray-900">
                    {u.hospitableName}
                    {u.propertyName && <span className="font-normal text-gray-600"> · {u.propertyName}</span>}
                  </p>
                  <p className="text-xs text-gray-600">
                    {u.hostEmail || "Unknown host"}
                    {u.hostName ? ` (${u.hostName})` : ""} · {u.reason === "host" ? "disconnected by the host" : u.status}
                    {u.since ? ` since ${new Date(u.since).toLocaleDateString("en-NZ")}` : ""}
                  </p>
                </div>
                <button
                  onClick={() =>
                    run(
                      `unlink:${u.hospitablePropertyId}`,
                      { action: "unlink", hospitablePropertyId: u.hospitablePropertyId },
                      () => `Unlinked ${u.hospitableName}.`
                    )
                  }
                  disabled={!!busy}
                  className={`${button} bg-gray-900 text-white hover:bg-gray-800`}
                >
                  {busy === `unlink:${u.hospitablePropertyId}` ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Unlink size={15} />
                  )}{" "}
                  Co-host removed, unlink
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {data.hospitableProperties.length === 0 ? (
        <div className="glass-card rounded-2xl p-6 text-sm text-gray-600">
          No properties in Hospitable yet. They appear here once a host invites the co-host account and Hospitable
          imports the listing.
        </div>
      ) : (
        <ul className="space-y-3">
          {data.hospitableProperties.map((p) => (
            <PropertyRow key={p.id} property={p} data={data} busy={busy} run={run} />
          ))}
        </ul>
      )}
    </div>
  );
}

function PropertyRow({
  property,
  data,
  busy,
  run,
}: {
  property: AdminHospitableData["hospitableProperties"][number];
  data: AdminHospitableData;
  busy: string | null;
  run: (key: string, body: Record<string, unknown>) => Promise<void>;
}) {
  const link = data.links.find((l) => l.hospitable_property_id === property.id);
  const [userId, setUserId] = useState(link?.user_id ?? "");
  const [propertyId, setPropertyId] = useState(link?.property_id ?? "");
  const host = data.hosts.find((h) => h.id === userId);
  const linkedHost = link && data.hosts.find((h) => h.id === link.user_id);
  const linkedProperty = linkedHost?.properties.find((p) => p.id === link?.property_id);
  const changed = userId !== (link?.user_id ?? "") || propertyId !== (link?.property_id ?? "");

  return (
    <li className="glass-card rounded-2xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div>
          <p className="font-display font-semibold text-gray-900">{property.name}</p>
          {property.address && <p className="text-xs text-gray-500">{property.address}</p>}
        </div>
        <span
          className={`text-xs font-display font-semibold px-2.5 py-1 rounded-full ${
            link ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-gray-100 text-gray-600"
          }`}
        >
          {link ? `Linked: ${linkedHost?.email ?? "?"} · ${linkedProperty?.name ?? "?"}` : "Not linked"}
        </span>
      </div>
      <div className="grid sm:grid-cols-[1fr_1fr_auto] gap-2 items-center">
        <select
          aria-label="Host"
          value={userId}
          onChange={(e) => {
            setUserId(e.target.value);
            setPropertyId("");
          }}
          className={select}
        >
          <option value="">Choose a host…</option>
          {data.hosts.map((h) => (
            <option key={h.id} value={h.id}>
              {h.email}
              {h.name ? ` (${h.name})` : ""}
            </option>
          ))}
        </select>
        <select
          aria-label="Their property"
          value={propertyId}
          onChange={(e) => setPropertyId(e.target.value)}
          disabled={!host}
          className={select}
        >
          <option value="">{host && host.properties.length === 0 ? "No properties saved yet" : "Choose their property…"}</option>
          {host?.properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <div className="flex gap-2">
          <button
            onClick={() =>
              run(`link:${property.id}`, {
                action: "link",
                hospitablePropertyId: property.id,
                hospitableName: property.name,
                userId,
                propertyId,
              })
            }
            disabled={!!busy || !userId || !propertyId || !changed}
            className={`${button} bg-gray-900 text-white hover:bg-gray-800`}
          >
            {busy === `link:${property.id}` ? <Loader2 size={15} className="animate-spin" /> : <Link2 size={15} />} Link
          </button>
          {link && (
            <button
              onClick={() => run(`unlink:${property.id}`, { action: "unlink", hospitablePropertyId: property.id })}
              disabled={!!busy}
              className={`${button} border border-gray-200 text-gray-700 hover:bg-gray-50`}
            >
              <Unlink size={15} /> Unlink
            </button>
          )}
        </div>
      </div>
    </li>
  );
}
