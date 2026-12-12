"use client";

import { browserSupabase, check, currentUserId } from "@/lib/supabase/browser";

// The host's name and phone live on their profile (Account settings) and
// in host_details ("Your details" in the Cleaning Scheduler, shown to
// cleaners). Saving either one writes both, so they always match. The
// email in host_details is left alone: it's where cleaners' replies go, and
// can differ from the login email.

export type AccountDetails = {
  userId: string;
  name: string;
  phone: string;
  email: string;
  // Set while an email change waits for confirmation.
  newEmail: string | null;
  subscriptionStatus: string;
  cancelAt: string | null;
};

export async function loadAccount(): Promise<AccountDetails> {
  const db = browserSupabase();
  // getUser asks the server, so new_email is current after a confirmation.
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) throw new Error("You've been logged out. Please log in again.");
  const profile = check(
    await db
      .from("profiles")
      .select("name,phone,subscription_status,cancel_at")
      .eq("id", data.user.id)
      .maybeSingle(),
    "load your account"
  ) as { name: string; phone: string; subscription_status: string; cancel_at: string | null } | null;
  return {
    userId: data.user.id,
    name: profile?.name ?? "",
    phone: profile?.phone ?? "",
    email: data.user.email ?? "",
    newEmail: data.user.new_email ?? null,
    subscriptionStatus: profile?.subscription_status ?? "none",
    cancelAt: profile?.cancel_at ?? null,
  };
}

async function updateProfile(userId: string, name: string, phone: string): Promise<void> {
  check(await browserSupabase().from("profiles").update({ name, phone }).eq("id", userId), "save your details");
}

// From Account settings.
export async function saveAccountDetails(details: { name: string; phone: string }): Promise<void> {
  const userId = await currentUserId();
  const db = browserSupabase();
  await updateProfile(userId, details.name, details.phone);

  const updated = check(
    await db
      .from("host_details")
      .update({ name: details.name, phone: details.phone, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .select("user_id"),
    "update your Cleaning Scheduler details"
  ) as unknown[] | null;
  if (updated && updated.length > 0) return;

  // No "Your details" yet: start them, with the login email for replies.
  const { data } = await db.auth.getSession();
  check(
    await db.from("host_details").insert({
      user_id: userId,
      name: details.name,
      phone: details.phone,
      email: data.session?.user.email ?? "",
    }),
    "update your Cleaning Scheduler details"
  );
}

// From "Your details" in the Cleaning Scheduler.
export async function syncProfileFromHostDetails(details: { name: string; phone: string }): Promise<void> {
  await updateProfile(await currentUserId(), details.name.slice(0, 100), details.phone.slice(0, 40));
}
