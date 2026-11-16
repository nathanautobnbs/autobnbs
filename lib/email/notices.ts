// Server-only: the account emails and alerts added in Section G, sent
// through lib/email/send.ts. Each is safe to call more than once: they're
// sent once per event (email_log).

import { recordActivity, toolLink } from "@/lib/activity/record";
import { supabaseRest } from "@/lib/cleaning/supabase";
import type { FlagReason } from "@/lib/guest-replies/types";
import { sendEmail } from "./send";
import {
  cleanerUndeliverableEmail,
  emailChangedEmail,
  guestNeedsYouEmail,
  passwordChangedEmail,
  propertiesAddedEmail,
  propertiesRemovedEmail,
  welcomeEmail,
} from "./templates";

const SUPPORT = "contact@autobnbs.com";

type Profile = { id: string; name: string; email: string; created_at: string };

async function get<T>(path: string): Promise<T[]> {
  const res = await supabaseRest(path, { method: "GET" });
  return (await res.json()) as T[];
}

async function profile(userId: string): Promise<Profile | null> {
  const [row] = await get<Profile>(`profiles?id=eq.${encodeURIComponent(userId)}&select=id,name,email,created_at`);
  return row ?? null;
}

async function propertyNames(userId: string): Promise<string[]> {
  const rows = await get<{ name: string }>(`properties?user_id=eq.${encodeURIComponent(userId)}&select=name&order=created_at`);
  return rows.map((r) => r.name).filter(Boolean);
}

// ---------- Welcome ----------

// Once per account, for accounts made in the last two days (so a host who
// signed up before this existed doesn't get one the next time they log in).
export async function sendWelcome(userId: string, siteUrl: string): Promise<void> {
  const p = await profile(userId);
  if (!p?.email) return;
  if (Date.now() - Date.parse(p.created_at) > 2 * 86_400_000) return;
  const email = welcomeEmail(p.name, siteUrl);
  await sendEmail({ ...email, to: p.email, replyTo: SUPPORT, kind: "welcome", once: userId, audience: "host", userId, category: "tips", siteUrl });
}

// ---------- Plan changes ----------

export async function sendPlanChangeEmail(
  userId: string,
  change: { from: number; to: number; charge: string | null; nextBillingDate: string | null; ref: string },
  siteUrl: string
): Promise<void> {
  if (change.from === change.to) return;
  const p = await profile(userId);
  if (!p?.email) return;
  const properties = await propertyNames(userId).catch(() => []);
  const email =
    change.to > change.from
      ? propertiesAddedEmail(p.name, { added: change.to - change.from, total: change.to, charge: change.charge, properties }, siteUrl)
      : propertiesRemovedEmail(p.name, { removed: change.from - change.to, total: change.to, nextBillingDate: change.nextBillingDate, properties }, siteUrl);
  await sendEmail({
    ...email,
    to: p.email,
    replyTo: SUPPORT,
    kind: change.to > change.from ? "plan.properties_added" : "plan.properties_removed",
    once: change.ref,
    audience: "host",
    userId,
    category: "essential",
    siteUrl,
  });
}

// ---------- Security ----------

export async function sendPasswordChanged(userId: string, siteUrl: string, at = new Date()): Promise<void> {
  const p = await profile(userId);
  if (!p?.email) return;
  const email = passwordChangedEmail(p.name, p.email, at, siteUrl);
  await sendEmail({
    ...email,
    to: p.email,
    replyTo: SUPPORT,
    kind: "security.password_changed",
    once: `${userId}:${at.toISOString()}`,
    audience: "host",
    userId,
    category: "essential",
    siteUrl,
  });
}

// "Your email was changed", to the old address and the new one, for each
// change not yet told about (for one host, or everyone from the cron).
export async function sendEmailChangeNotices(siteUrl: string, userId?: string): Promise<number> {
  const filter = userId ? `&user_id=eq.${encodeURIComponent(userId)}` : "";
  const changes = await get<{ id: number; user_id: string; old_email: string; new_email: string; changed_at: string }>(
    `email_changes?notified_at=is.null${filter}&select=id,user_id,old_email,new_email,changed_at&order=changed_at&limit=50`
  );
  let sent = 0;
  for (const c of changes) {
    try {
      const p = await profile(c.user_id);
      const at = new Date(c.changed_at);
      for (const to of ["old", "new"] as const) {
        const email = emailChangedEmail(p?.name ?? "", { oldEmail: c.old_email, newEmail: c.new_email, at, to }, siteUrl);
        await sendEmail({
          ...email,
          to: to === "old" ? c.old_email : c.new_email,
          replyTo: SUPPORT,
          kind: `security.email_changed_${to}`,
          once: String(c.id),
          audience: "host",
          userId: c.user_id,
          category: "essential",
          siteUrl,
        });
      }
      await supabaseRest(`email_changes?id=eq.${c.id}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ notified_at: new Date().toISOString() }),
      });
      sent++;
    } catch (err) {
      console.error(`Email-change notice ${c.id} failed:`, err);
    }
  }
  return sent;
}

// ---------- AI Guest Replies ----------

export async function notifyGuestNeedsHost(
  userId: string,
  g: { conversationId: string; messageAt: string; guestName: string; propertyId: string; propertyName: string; reason: FlagReason; summary: string; message: string },
  siteUrl: string
): Promise<void> {
  await recordActivity({
    userId,
    propertyId: g.propertyId,
    type: "guest.needs_host",
    title: `${g.guestName || "A guest"} needs you at ${g.propertyName}: ${g.summary}`,
    link: toolLink("guests", g.propertyId),
    key: `guest.needs_host:${g.conversationId}:${g.messageAt}`,
  });
  const p = await profile(userId);
  if (!p?.email) return;
  const email = guestNeedsYouEmail(p.name, g, siteUrl);
  await sendEmail({
    ...email,
    to: p.email,
    kind: "guest.needs_host",
    once: `${g.conversationId}:${g.messageAt}`,
    audience: "host",
    userId,
    category: "essential",
    siteUrl,
  });
}

// ---------- Bounces and spam complaints (from /api/resend/webhook) ----------

type LogRow = { id: number; user_id: string | null; kind: string; audience: string; to_email: string; cleaner_id: string | null; status: string };

// Records it on the email's log row. For an email to a cleaner, also tells
// the host (a dashboard notice in the Cleaning Scheduler, and an email).
// A host's own address bouncing shows on /admin.
export async function recordUndeliverable(
  resendId: string,
  problem: "bounced" | "complained",
  detail: { subject: string; message: string },
  siteUrl: string
): Promise<"unknown" | "recorded"> {
  const [row] = await get<LogRow>(
    `email_log?resend_id=eq.${encodeURIComponent(resendId)}&select=id,user_id,kind,audience,to_email,cleaner_id,status`
  );
  if (!row) return "unknown";
  await supabaseRest(`email_log?id=eq.${row.id}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ status: problem, problem_at: new Date().toISOString(), error: detail.message.slice(0, 500) || null }),
  });
  if (row.audience !== "cleaner" || !row.user_id) return "recorded";

  const [cleaner] = await get<{ name: string; email: string }>(
    row.cleaner_id
      ? `cleaners?id=eq.${row.cleaner_id}&user_id=eq.${row.user_id}&select=name,email`
      : `cleaners?email=ilike.${encodeURIComponent(row.to_email)}&user_id=eq.${row.user_id}&select=name,email&limit=1`
  ).catch(() => []);
  const cleanerName = cleaner?.name || row.to_email;
  const message =
    problem === "bounced"
      ? `We couldn't deliver to ${cleanerName} (${row.to_email}): check their email address.`
      : `${cleanerName} (${row.to_email}) marked our email as spam, so they won't get more emails from us. Call them, or give them a different address.`;

  // The dashboard notice (Cleaning Scheduler), once per address and problem.
  const ref = `${row.to_email.toLowerCase()}:${problem}`.slice(0, 300);
  await supabaseRest("cleaning_notices?on_conflict=user_id,kind,ref", {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify({ user_id: row.user_id, kind: "cleaner_undeliverable", ref, audience: "host", message, show_on_dashboard: true }),
  });

  await recordActivity({
    userId: row.user_id,
    type: "cleaning.undeliverable",
    title: problem === "bounced" ? `Email to ${cleanerName} bounced: check their email address` : `${cleanerName} marked our email as spam`,
    link: toolLink("cleaning"),
    key: `cleaning.undeliverable:${ref}`,
  });
  const p = await profile(row.user_id);
  if (p?.email) {
    const email = cleanerUndeliverableEmail(p.name, { cleanerName, cleanerEmail: row.to_email, problem, subject: detail.subject }, siteUrl);
    await sendEmail({
      ...email,
      to: p.email,
      kind: "cleaning.cleaner_undeliverable",
      once: `${row.user_id}:${ref}`,
      audience: "host",
      userId: row.user_id,
      category: "essential",
      siteUrl,
    });
  }
  return "recorded";
}

// For /admin: hosts' own addresses that bounced or marked us as spam.
export async function hostEmailProblems(limit = 50): Promise<{ to: string; kind: string; status: string; at: string; error: string | null; userId: string | null }[]> {
  const rows = await get<{ to_email: string; kind: string; status: string; problem_at: string; error: string | null; user_id: string | null }>(
    `email_log?problem_at=not.is.null&audience=eq.host&select=to_email,kind,status,problem_at,error,user_id&order=problem_at.desc&limit=${limit}`
  );
  return rows.map((r) => ({ to: r.to_email, kind: r.kind, status: r.status, at: r.problem_at, error: r.error, userId: r.user_id }));
}
