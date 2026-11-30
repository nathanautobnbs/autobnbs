// Isolation test: can someone who isn't signed in (the public "anon" key,
// which ships in every page) read or change hosts' data?
//
//   node --env-file=.env.local scripts/test-isolation.mjs
//
// 1. Static: every table created in supabase/*.sql turns on row level
//    security in the SQL files.
// 2. Live, read-only: with only the anon key, every table returns no rows
//    (or is refused), every server-only function is refused, and private
//    storage buckets list nothing. Nothing is written: the write checks use
//    filters that match no rows, so even a hole would change nothing.
//
// Host-to-host isolation (host A can't read host B's rows) is enforced by
// the same policies (user_id = auth.uid()); testing it live needs two
// throwaway accounts, so it isn't done here.
import { readFileSync, readdirSync } from "node:fs";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !anon) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and the anon/publishable key (node --env-file=.env.local ...).");
  process.exit(2);
}

let failures = 0;
const result = (ok, label, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? `  (${detail})` : ""}`);
};

// ---- 1. Static ----
const sql = readdirSync("supabase")
  .filter((f) => f.endsWith(".sql"))
  .map((f) => readFileSync(`supabase/${f}`, "utf8"))
  .join("\n")
  .toLowerCase();
const tables = [...new Set([...sql.matchAll(/create table if not exists (?:public\.)?([a-z_]+)/g)].map((m) => m[1]))].sort();
// Some files turn it on in a loop over a list of names
// (execute format('alter table public.%I enable row level security', t)).
const looped = new Set();
for (const m of sql.matchAll(/execute format\('alter table public\.%i enable row level security'/g)) {
  const before = sql.slice(Math.max(0, m.index - 1500), m.index);
  const list = before.slice(before.lastIndexOf("array["));
  for (const q of list.matchAll(/'([a-z_]+)'/g)) looped.add(q[1]);
}
for (const t of tables) {
  const rls = looped.has(t) || new RegExp(`alter table (?:public\\.)?${t} enable row level security`).test(sql);
  result(rls, `RLS turned on for ${t}`);
}

// ---- 2. Live, anon key only ----
const headers = { apikey: anon, Authorization: `Bearer ${anon}` };
for (const t of tables) {
  const res = await fetch(`${url}/rest/v1/${t}?select=*&limit=1`, { headers });
  const body = await res.json().catch(() => null);
  const ok = !res.ok || (Array.isArray(body) && body.length === 0);
  result(ok, `anon can't read ${t}`, res.ok ? `${body?.length ?? "?"} rows` : `HTTP ${res.status}`);
}

// A PATCH that matches nothing: allowed or not, it changes no data. A
// refusal (401/403/404) is what we want; 200/204 means updates aren't blocked
// by grants (RLS would still hide every row from anon).
for (const t of ["profiles", "properties", "cleaning_jobs", "newsletter_issues"]) {
  const res = await fetch(`${url}/rest/v1/${t}?id=eq.00000000-0000-0000-0000-000000000000`, {
    method: "PATCH",
    headers: { ...headers, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({}),
  });
  result(res.status >= 400, `anon can't update ${t}`, `HTTP ${res.status}`);
}

const rpcs = {
  replace_bookings_for: { p_user: "00000000-0000-0000-0000-000000000000", p_property: "x", p_bookings: [] },
  take_usage: {},
  refund_usage: {},
  take_walkthrough_video: {},
  refund_walkthrough_video: {},
  finish_walkthrough_job: {},
  accept_terms: {},
  accept_photo_accuracy: {},
};
for (const [fn, args] of Object.entries(rpcs)) {
  const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  result(res.status >= 400, `anon can't call ${fn}()`, `HTTP ${res.status}`);
}

const buckets = await fetch(`${url}/storage/v1/bucket`, { headers }).then((r) => r.json().catch(() => null));
result(!Array.isArray(buckets) || buckets.every((b) => b.public), "anon sees no private buckets", Array.isArray(buckets) ? `${buckets.length} listed` : "refused");

console.log(failures ? `\n${failures} check(s) failed.` : "\nAll isolation checks passed.");
process.exit(failures ? 1 : 0);
