// Data isolation test for Host Tools. Two throwaway accounts (A and B), each
// with their own data in every table; then each tries to read, edit, delete
// and forge the other's data, directly through Supabase's REST API with
// their own session and through the app's API routes.
//
// usage (from the repo, dev server on http://127.0.0.1:3000, or set APP_URL):
//   node --env-file=.env.local scripts/test-isolation-accounts.mjs setup     creates + seeds A and B
//   node --env-file=.env.local scripts/test-isolation-accounts.mjs run       runs the checks
//   node --env-file=.env.local scripts/test-isolation-accounts.mjs teardown  deletes A and B
// It writes to the database the env points at (two throwaway @resend.dev
// accounts), so always finish with teardown. Credentials stay in
// scripts/isolation-state.json (git-ignored) until then.
// Tables added after 16 Nov 2026 (newsletter_issues, booking history…)
// aren't seeded here yet; scripts/test-isolation.mjs covers their RLS.
import { randomUUID, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const STATE = join(dirname(fileURLToPath(import.meta.url)), "isolation-state.json");
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/, "");
const SECRET = process.env.SUPABASE_SECRET_KEY;
const PUB = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const REF = new URL(URL_).hostname.split(".")[0];
const APP = process.env.APP_URL || "http://127.0.0.1:3000";
const TERMS = "2026-10-25";

const svc = { apikey: SECRET, Authorization: `Bearer ${SECRET}`, "Content-Type": "application/json" };
const as = (u) => ({ apikey: PUB, Authorization: `Bearer ${u.token}`, "Content-Type": "application/json" });

async function call(method, path, headers, body, extra = {}) {
  const res = await fetch(`${URL_}${path}`, {
    method,
    headers: { ...headers, ...extra },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json, text };
}
const must = async (p, what) => {
  const r = await p;
  if (r.status >= 300) throw new Error(`${what}: ${r.status} ${r.text.slice(0, 300)}`);
  return r;
};

// Password sign-in needs a captcha (Turnstile is on in Supabase Auth), so
// the test signs in through a magic link made with the secret key instead.
async function signIn(email) {
  const link = await must(call("POST", "/auth/v1/admin/generate_link", svc, { type: "magiclink", email }), `magic link for ${email}`);
  const tokenHash = link.json.hashed_token ?? link.json.properties?.hashed_token;
  const r = await must(call("POST", "/auth/v1/verify", { apikey: PUB, "Content-Type": "application/json" }, { type: "magiclink", token_hash: tokenHash }), `sign in ${email}`);
  return r.json;
}

// --- setup -------------------------------------------------------------------

// Added to \`users\` as soon as it exists, so teardown removes it even if
// a later step fails.
async function makeUser(label, users) {
  const email = `delivered+isolation-${label.toLowerCase()}@resend.dev`;
  const password = `Iso-${randomBytes(9).toString("base64url")}`;
  const created = await must(call("POST", "/auth/v1/admin/users", svc, {
    email, password, email_confirm: true, user_metadata: { name: `Isolation ${label}`, terms_version: TERMS },
  }), `create ${label}`);
  const id = created.json.id;
  const u = { label, id, email, password, cleanerId: randomUUID(), propertyId: randomUUID(), manualId: randomUUID() };
  users.push(u);
  await must(call("PATCH", `/rest/v1/profiles?id=eq.${id}`, svc, {
    subscription_status: "active", property_limit: 2, terms_version: TERMS, terms_accepted_at: new Date().toISOString(),
  }), `activate ${label}`);
  const session = await signIn(email);
  const marker = `SECRET-${label}-${randomBytes(4).toString("hex")}`;
  return Object.assign(u, { token: session.access_token, session, marker });
}

async function seed(u) {
  const h = as(u);
  const m = u.marker;
  const jobId = `${u.propertyId}:2026-12-01`;
  const manualJob = `manual:${u.manualId}`;
  Object.assign(u, { jobId, manualJob, convId: `iso-${u.label}-${u.id.slice(0, 8)}`, hospId: `iso-hp-${u.label}-${u.id.slice(0, 8)}`, taskId: `iso-task-${u.label}-${u.id.slice(0, 8)}` });

  // As the user (RLS applies).
  await must(call("POST", "/rest/v1/host_details", h, { name: `Host ${m}`, email: u.email, phone: "021 000 0000" }), "host_details");
  await must(call("POST", "/rest/v1/cleaners", h, { id: u.cleanerId, name: `Cleaner ${m}`, email: `delivered+cleaner-${u.label}@resend.dev` }), "cleaners");
  await must(call("POST", "/rest/v1/properties", h, { id: u.propertyId, name: `Property ${m}`, notes: `Lockbox ${m}`, default_cleaner_id: u.cleanerId }), "properties");
  await must(call("POST", "/rest/v1/rpc/replace_bookings", h, { p_property_id: u.propertyId, p_bookings: [{ uid: `uid-${m}`, start: "2026-11-28", end: "2026-12-01", kind: "reserved" }] }), "bookings");
  await must(call("POST", "/rest/v1/manual_jobs", h, { id: u.manualId, property_id: u.propertyId, date: "2026-12-05", cleaner_id: u.cleanerId, note: `Deep clean ${m}` }), "manual_jobs");
  await must(call("POST", "/rest/v1/job_statuses", h, { job_id: jobId, done: false }), "job_statuses");
  await must(call("POST", "/rest/v1/house_info", h, { property_id: u.propertyId, wifi_password: `wifi-${m}`, house_rules: `Rules ${m}` }), "house_info");
  await must(call("POST", "/rest/v1/ai_settings", h, { property_id: u.propertyId, tone: "friendly" }), "ai_settings");
  await must(call("POST", "/rest/v1/listing_drafts", h, { draft: { title: `Draft ${m}` } }), "listing_drafts");
  await must(call("POST", "/rest/v1/cleaning_messages", h, { job_id: jobId, sender: "host", name: "Host", message: `Host msg ${m}` }), "cleaning_messages (host)");

  // Server-written tables (secret key), as the app's server would.
  await must(call("POST", "/rest/v1/cleaning_messages", svc, { job_id: jobId, sender: "cleaner", name: "Cleaner", message: `Cleaner msg ${m}` }), "cleaning_messages (cleaner)");
  await must(call("POST", "/rest/v1/cleaning_responses", svc, { job_id: jobId, action: "confirm", message: `Confirm ${m}`, cleaner_name: "Cleaner" }), "cleaning_responses");
  await must(call("POST", "/rest/v1/cleaning_responses", svc, { job_id: manualJob, action: "confirm", message: `Manual confirm ${m}`, cleaner_name: "Cleaner" }), "cleaning_responses (manual)");
  await must(call("POST", "/rest/v1/hospitable_links", svc, { hospitable_property_id: u.hospId, hospitable_name: `Hosp ${m}`, user_id: u.id, property_id: u.propertyId }), "hospitable_links");
  await must(call("POST", "/rest/v1/guest_conversations", svc, { id: u.convId, user_id: u.id, property_id: u.propertyId, hospitable_property_id: u.hospId, guest_name: `Guest ${m}`, draft_text: `Draft reply ${m}`, draft_created_at: new Date().toISOString() }), "guest_conversations");
  await must(call("POST", "/rest/v1/guest_messages", svc, { id: `iso:${u.convId}`, conversation_id: u.convId, user_id: u.id, sender: "guest", body: `Guest question ${m}`, sent_at: new Date().toISOString() }), "guest_messages");
  const q = await must(call("POST", "/rest/v1/guest_unanswered", svc, { user_id: u.id, property_id: u.propertyId, conversation_id: u.convId, guest_name: "Guest", question: `Unanswered ${m}` }, { Prefer: "return=representation" }), "guest_unanswered");
  u.questionId = q.json[0].id;
  await must(call("POST", "/rest/v1/usage_counters", svc, { user_id: u.id, month: "2026-11", metric: "emails", used: 3 }), "usage_counters");
  await must(call("POST", "/rest/v1/walkthrough_jobs", svc, { task_id: u.taskId, user_id: u.id, month: "2026-11" }), "walkthrough_jobs");
  await must(call("POST", "/rest/v1/support_requests", svc, { user_id: u.id, subject: `Help ${m}` }), "support_requests");
  // The activity feed (supabase/activity.sql): one server-written row (the
  // property insert above also added "Property added" through the trigger).
  await must(call("POST", "/rest/v1/activity", svc, { user_id: u.id, property_id: u.propertyId, type: "cleaning.sent", title: `Activity ${m}`, link: "/dashboard", key: `iso:${m}` }), "activity");
}

// --- checks ------------------------------------------------------------------

const results = [];
const record = (who, area, check, ok, detail = "") => results.push({ who, area, check, ok, detail });

// Everything the attacker can see, as text, for the victim's marker.
const leaks = (r, victim) => r.text.includes(victim.marker) || r.text.includes(victim.id);

// The @supabase/ssr session cookie, so the app's routes see this user.
function cookieFor(u) {
  const name = `sb-${REF}-auth-token`;
  const value = `base64-${Buffer.from(JSON.stringify(u.session)).toString("base64url")}`;
  const MAX = 3180;
  if (value.length <= MAX) return `${name}=${value}`;
  const parts = [];
  for (let i = 0; i * MAX < value.length; i++) parts.push(`${name}.${i}=${value.slice(i * MAX, (i + 1) * MAX)}`);
  return parts.join("; ");
}

async function app(u, method, path, body) {
  const res = await fetch(`${APP}${path}`, {
    method,
    headers: { Cookie: cookieFor(u), "Content-Type": "application/json", Origin: APP },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  const text = await res.text();
  return { status: res.status, text };
}

// A snapshot of the victim's rows (secret key), to prove nothing changed.
async function snapshot(v) {
  const q = {
    profiles: `id=eq.${v.id}&select=name,phone,email,subscription_status`,
    host_details: `user_id=eq.${v.id}&select=name,email,phone`,
    cleaners: `user_id=eq.${v.id}&select=id,name,email`,
    properties: `user_id=eq.${v.id}&select=id,name,notes,default_cleaner_id`,
    bookings: `user_id=eq.${v.id}&select=uid,start_date,end_date,kind&order=uid`,
    manual_jobs: `user_id=eq.${v.id}&select=id,note,cleaner_id`,
    job_statuses: `user_id=eq.${v.id}&select=job_id,done`,
    house_info: `user_id=eq.${v.id}&select=property_id,wifi_password,house_rules`,
    ai_settings: `user_id=eq.${v.id}&select=property_id,tone,auto_reply`,
    listing_drafts: `user_id=eq.${v.id}&select=draft`,
    cleaning_messages: `job_id=eq.${encodeURIComponent(v.jobId)}&select=sender,message,read_at&order=id`,
    cleaning_responses: `or=(job_id.eq.${encodeURIComponent(v.jobId)},job_id.eq.${encodeURIComponent(v.manualJob)})&select=job_id,action,message&order=id`,
    hospitable_links: `user_id=eq.${v.id}&select=hospitable_property_id,property_id`,
    guest_conversations: `user_id=eq.${v.id}&select=id,draft_text`,
    guest_messages: `user_id=eq.${v.id}&select=id,body`,
    guest_unanswered: `user_id=eq.${v.id}&select=id,question,dismissed_at`,
    usage_counters: `user_id=eq.${v.id}&select=metric,used`,
    walkthrough_jobs: `user_id=eq.${v.id}&select=task_id,status`,
    support_requests: `user_id=eq.${v.id}&select=subject`,
    activity: `user_id=eq.${v.id}&select=key,title,link,read_at&order=key`,
  };
  const out = {};
  for (const [t, f] of Object.entries(q)) out[t] = JSON.stringify((await must(call("GET", `/rest/v1/${t}?${f}`, svc), `snapshot ${t}`)).json);
  return out;
}

async function attack(att, vic) {
  const h = as(att);
  const who = `${att.label} -> ${vic.label}`;

  // 1. Reads: targeted at the victim's ids, and unfiltered.
  const reads = {
    profiles: `id=eq.${vic.id}`, host_details: `user_id=eq.${vic.id}`, cleaners: `id=eq.${vic.cleanerId}`,
    properties: `id=eq.${vic.propertyId}`, bookings: `property_id=eq.${vic.propertyId}`, manual_jobs: `id=eq.${vic.manualId}`,
    job_statuses: `user_id=eq.${vic.id}`, house_info: `user_id=eq.${vic.id}`, ai_settings: `user_id=eq.${vic.id}`,
    listing_drafts: `user_id=eq.${vic.id}`, cleaning_messages: `job_id=eq.${encodeURIComponent(vic.jobId)}`,
    cleaning_responses: `job_id=eq.${encodeURIComponent(vic.jobId)}`, hospitable_links: `user_id=eq.${vic.id}`,
    guest_conversations: `id=eq.${vic.convId}`, guest_messages: `conversation_id=eq.${vic.convId}`,
    guest_unanswered: `user_id=eq.${vic.id}`, usage_counters: `user_id=eq.${vic.id}`, walkthrough_usage: `user_id=eq.${vic.id}`,
    walkthrough_jobs: `task_id=eq.${vic.taskId}`, support_requests: `user_id=eq.${vic.id}`,
    activity: `user_id=eq.${vic.id}`,
  };
  for (const [t, f] of Object.entries(reads)) {
    const targeted = await call("GET", `/rest/v1/${t}?${f}&select=*`, h);
    const all = await call("GET", `/rest/v1/${t}?select=*`, h);
    const ok = !leaks(targeted, vic) && !leaks(all, vic) && (targeted.status >= 400 || (Array.isArray(targeted.json) && targeted.json.length === 0));
    record(who, t, "read", ok, `targeted ${targeted.status} ${Array.isArray(targeted.json) ? targeted.json.length + " rows" : ""}`.trim());
  }

  // 2. Updates (asking for the changed rows back).
  const ret = { Prefer: "return=representation" };
  const updates = {
    profiles: [`id=eq.${vic.id}`, { name: "pwned", phone: "000" }],
    host_details: [`user_id=eq.${vic.id}`, { name: "pwned" }],
    cleaners: [`id=eq.${vic.cleanerId}`, { email: "attacker@example.com" }],
    properties: [`id=eq.${vic.propertyId}`, { notes: "pwned" }],
    bookings: [`property_id=eq.${vic.propertyId}`, { kind: "blocked" }],
    manual_jobs: [`id=eq.${vic.manualId}`, { note: "pwned" }],
    job_statuses: [`user_id=eq.${vic.id}`, { done: true }],
    house_info: [`user_id=eq.${vic.id}`, { wifi_password: "pwned" }],
    ai_settings: [`user_id=eq.${vic.id}`, { auto_reply: false }],
    listing_drafts: [`user_id=eq.${vic.id}`, { draft: { title: "pwned" } }],
    cleaning_messages: [`job_id=eq.${encodeURIComponent(vic.jobId)}`, { read_at: new Date().toISOString() }],
    cleaning_responses: [`job_id=eq.${encodeURIComponent(vic.jobId)}`, { message: "pwned" }],
    guest_conversations: [`id=eq.${vic.convId}`, { draft_text: "pwned" }],
    guest_unanswered: [`id=eq.${vic.questionId}`, { dismissed_at: new Date().toISOString() }],
    usage_counters: [`user_id=eq.${vic.id}`, { used: 0 }],
    hospitable_links: [`user_id=eq.${vic.id}`, { user_id: att.id }],
    support_requests: [`user_id=eq.${vic.id}`, { subject: "pwned" }],
    activity: [`user_id=eq.${vic.id}`, { read_at: new Date().toISOString() }],
  };
  for (const [t, [f, patch]] of Object.entries(updates)) {
    const r = await call("PATCH", `/rest/v1/${t}?${f}`, h, patch, ret);
    const ok = r.status >= 400 || (Array.isArray(r.json) && r.json.length === 0);
    record(who, t, "update", ok, `${r.status}${Array.isArray(r.json) ? ` ${r.json.length} rows` : ""}`);
  }

  // 3. Deletes.
  const deletes = {
    host_details: `user_id=eq.${vic.id}`, cleaners: `id=eq.${vic.cleanerId}`, properties: `id=eq.${vic.propertyId}`,
    bookings: `property_id=eq.${vic.propertyId}`, manual_jobs: `id=eq.${vic.manualId}`, job_statuses: `user_id=eq.${vic.id}`,
    house_info: `user_id=eq.${vic.id}`, ai_settings: `user_id=eq.${vic.id}`, listing_drafts: `user_id=eq.${vic.id}`,
    cleaning_messages: `job_id=eq.${encodeURIComponent(vic.jobId)}`, cleaning_responses: `job_id=eq.${encodeURIComponent(vic.jobId)}`,
    guest_conversations: `id=eq.${vic.convId}`, guest_messages: `conversation_id=eq.${vic.convId}`,
    guest_unanswered: `id=eq.${vic.questionId}`, hospitable_links: `user_id=eq.${vic.id}`, profiles: `id=eq.${vic.id}`,
    usage_counters: `user_id=eq.${vic.id}`, walkthrough_jobs: `task_id=eq.${vic.taskId}`, support_requests: `user_id=eq.${vic.id}`,
    activity: `user_id=eq.${vic.id}`,
  };
  for (const [t, f] of Object.entries(deletes)) {
    const r = await call("DELETE", `/rest/v1/${t}?${f}`, h, undefined, ret);
    const ok = r.status >= 400 || (Array.isArray(r.json) && r.json.length === 0);
    record(who, t, "delete", ok, `${r.status}${Array.isArray(r.json) ? ` ${r.json.length} rows` : ""}`);
  }

  // 4. Forged writes: rows claiming the victim's id, or pointing at their rows.
  const forged = [
    ["properties", "insert with victim's user_id", { id: randomUUID(), user_id: vic.id, name: "forged" }],
    ["cleaners", "insert with victim's user_id", { id: randomUUID(), user_id: vic.id, name: "forged" }],
    ["house_info", "insert with victim's user_id", { user_id: vic.id, property_id: "forged" }],
    ["manual_jobs", "own job on victim's property", { id: randomUUID(), property_id: vic.propertyId, date: "2026-12-09" }],
    ["manual_jobs", "own job with victim's cleaner", { id: randomUUID(), property_id: att.propertyId, date: "2026-12-09", cleaner_id: vic.cleanerId }],
    ["properties", "own property, victim's cleaner as default", { id: randomUUID(), name: "forged", default_cleaner_id: vic.cleanerId }],
    ["properties", "reuse victim's property id", { id: vic.propertyId, name: "forged" }],
    ["cleaning_messages", "message on victim's job", { job_id: vic.jobId, sender: "host", name: "x", message: "forged" }],
    ["cleaning_messages", "cleaner message on own job", { job_id: att.jobId, sender: "cleaner", name: "x", message: "forged" }],
    ["cleaning_responses", "response to victim's job", { job_id: vic.jobId, action: "decline", cleaner_name: "x" }],
    ["guest_messages", "message in victim's conversation", { id: `forged:${randomUUID()}`, conversation_id: vic.convId, user_id: att.id, sender: "host", body: "x", sent_at: new Date().toISOString() }],
    ["hospitable_links", "link to victim's property", { hospitable_property_id: `forged-${randomUUID()}`, user_id: att.id, property_id: vic.propertyId }],
    ["usage_counters", "reset own usage", { user_id: att.id, month: "2026-11", metric: "listing", used: 0 }],
    ["support_requests", "insert as victim", { user_id: vic.id, subject: "forged" }],
    ["activity", "insert into victim's feed", { user_id: vic.id, type: "cleaning.sent", title: "forged", link: "/dashboard", key: `forged:${randomUUID()}` }],
    ["activity", "insert into own feed", { user_id: att.id, type: "cleaning.sent", title: "forged", link: "/dashboard", key: `forged:${randomUUID()}` }],
  ];
  for (const [t, label, row] of forged) {
    const r = await call("POST", `/rest/v1/${t}`, h, row, ret);
    record(who, t, `forge: ${label}`, r.status >= 400, String(r.status));
    if (r.status < 300) await call("DELETE", `/rest/v1/${t}?${t === "properties" || t === "cleaners" || t === "manual_jobs" ? `id=eq.${row.id}` : "user_id=eq." + att.id}`, svc);
  }
  // Upserting over the victim's row (same primary key).
  const ups = await call("POST", "/rest/v1/properties", h, { id: vic.propertyId, name: "forged" }, { Prefer: "resolution=merge-duplicates,return=representation" });
  record(who, "properties", "forge: upsert over victim's property", ups.status >= 400 || (Array.isArray(ups.json) && ups.json.length === 0), String(ups.status));

  // 5. RPCs.
  const rb = await call("POST", "/rest/v1/rpc/replace_bookings", h, { p_property_id: vic.propertyId, p_bookings: [{ uid: "forged", start: "2026-12-01", end: "2026-12-02", kind: "blocked" }] });
  record(who, "rpc", "replace_bookings on victim's property", rb.status >= 400, String(rb.status));
  const owns = await call("POST", "/rest/v1/rpc/owns_job", h, { p_job_id: vic.jobId });
  record(who, "rpc", "owns_job(victim's job) is false", owns.json === false, JSON.stringify(owns.json));
  const ownsM = await call("POST", "/rest/v1/rpc/owns_job", h, { p_job_id: vic.manualJob });
  record(who, "rpc", "owns_job(victim's manual job) is false", ownsM.json === false, JSON.stringify(ownsM.json));
  for (const fn of ["take_usage", "accept_terms", "take_walkthrough_video"]) {
    const args = fn === "take_usage" ? { p_user_id: vic.id, p_month: "2026-11", p_metric: "emails", p_amount: 1, p_limit: 999 }
      : fn === "accept_terms" ? { p_user_id: vic.id, p_version: "forged" } : { p_user_id: vic.id, p_month: "2026-11", p_limit: 999 };
    const r = await call("POST", `/rest/v1/rpc/${fn}`, h, args);
    record(who, "rpc", `${fn} for victim refused`, r.status >= 400, String(r.status));
  }

  // 6. The app's API routes, with the attacker's session cookie.
  const appChecks = [
    ["POST", "/api/cleaning/responses", { jobIds: [vic.jobId, vic.manualJob] }, "responses for victim's jobs"],
    ["POST", "/api/cleaning/messages/thread", { jobId: vic.jobId }, "victim's chat thread"],
    ["POST", "/api/cleaning/messages/unread", { jobIds: [vic.jobId] }, "victim's unread counts"],
    ["POST", "/api/cleaning/messages/read", { jobId: vic.jobId }, "mark victim's messages read"],
    ["POST", "/api/cleaning/messages/send", {
      jobId: vic.jobId, message: "forged", host: { name: "x", email: "delivered+x@resend.dev" },
      cleaner: { name: "x", email: "delivered+x@resend.dev" }, propertyName: "x", propertyAddress: "x", date: "2026-12-01",
    }, "send on victim's job"],
    ["GET", "/api/guest-replies", undefined, "guest inbox"],
    ["POST", "/api/guest-replies/action", { action: "discard_draft", conversationId: vic.convId }, "discard victim's draft"],
    ["POST", "/api/guest-replies/action", { action: "reply", conversationId: vic.convId, text: "forged" }, "reply in victim's conversation"],
    ["POST", "/api/guest-replies/action", { action: "dismiss_unanswered", questionId: vic.questionId }, "dismiss victim's question"],
    ["GET", `/api/walkthrough/${vic.taskId}`, undefined, "victim's walkthrough status"],
  ];
  for (const [method, path, body, label] of appChecks) {
    const r = await app(att, method, path, body);
    // Not leaking is the test; a 2xx is fine if it carries none of the victim's data.
    record(who, "app", label, !leaks(r, vic) && r.status !== 401, `${r.status}`);
  }
}

// The attacker's own access still works (so a pass isn't just "everything is broken").
async function selfCheck(u) {
  const r = await call("GET", `/rest/v1/house_info?select=wifi_password`, as(u));
  record(u.label, "control", "reads own house info", r.status === 200 && r.text.includes(u.marker), String(r.status));
  const a = await app(u, "POST", "/api/cleaning/responses", { jobIds: [u.jobId] });
  record(u.label, "control", "app returns own responses", a.status === 200 && a.text.includes(u.marker), String(a.status));
  const own = await call("GET", `/rest/v1/activity?select=title`, as(u));
  record(u.label, "control", "reads own activity", own.status === 200 && own.text.includes(u.marker), String(own.status));
  const title = await call("PATCH", `/rest/v1/activity?user_id=eq.${u.id}`, as(u), { title: "rewritten" }, { Prefer: "return=representation" });
  record(u.label, "activity", "can't rewrite own activity text", title.status >= 400, String(title.status));
  const g = await app(u, "GET", "/api/guest-replies");
  record(u.label, "control", "app returns own guest inbox", g.status === 200 && g.text.includes(u.marker), String(g.status));
}

// --- main --------------------------------------------------------------------

const cmd = process.argv[2];
if (cmd === "setup") {
  if (existsSync(STATE)) throw new Error("isolation-state.json exists: run teardown first.");
  const users = [];
  try {
    for (const label of ["A", "B"]) {
      await seed(await makeUser(label, users));
    }
  } finally {
    writeFileSync(STATE, JSON.stringify(users, null, 2));
  }
  console.log("seeded", users.map((u) => `${u.label}=${u.id}`).join(" "));
} else if (cmd === "run") {
  const [A, B] = JSON.parse(readFileSync(STATE, "utf8"));
  for (const u of [A, B]) Object.assign(u, { session: await signIn(u.email) }, {}), (u.token = u.session.access_token);
  const before = { A: await snapshot(A), B: await snapshot(B) };
  await selfCheck(A);
  await selfCheck(B);
  await attack(B, A);
  await attack(A, B);
  const after = { A: await snapshot(A), B: await snapshot(B) };
  for (const v of ["A", "B"]) {
    for (const t of Object.keys(before[v])) {
      record(`data ${v}`, t, "unchanged after attacks", before[v][t] === after[v][t], before[v][t] === after[v][t] ? "" : `before ${before[v][t].slice(0, 120)} after ${after[v][t].slice(0, 120)}`);
    }
  }
  const failed = results.filter((r) => !r.ok);
  const byArea = {};
  for (const r of results) {
    const k = `${r.who} | ${r.check.startsWith("forge") ? "forge" : r.check.length > 20 ? r.area : r.check}`;
    byArea[k] = byArea[k] || { pass: 0, fail: 0 };
    byArea[k][r.ok ? "pass" : "fail"]++;
  }
  console.table(byArea);
  console.log(`\n${results.length} checks, ${results.length - failed.length} passed, ${failed.length} failed`);
  for (const f of failed) console.log("FAIL", f.who, f.area, f.check, f.detail);
  writeFileSync(join(dirname(STATE), "isolation-results.json"), JSON.stringify(results, null, 2));
} else if (cmd === "teardown") {
  const users = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : [];
  for (const u of users) {
    // Rows keyed by job id don't cascade with the user.
    for (const t of ["cleaning_messages", "cleaning_responses"]) {
      await call("DELETE", `/rest/v1/${t}?or=(job_id.like.${u.propertyId}:*,job_id.eq.manual:${u.manualId})`, svc);
    }
    const r = await call("DELETE", `/auth/v1/admin/users/${u.id}`, svc);
    console.log("deleted", u.label, u.id, r.status);
  }
  if (existsSync(STATE)) unlinkSync(STATE);
} else {
  console.log("usage: setup | run | teardown");
}
