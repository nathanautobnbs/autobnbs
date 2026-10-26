// Server-only: who can open the admin pages (/admin/…). ADMIN_EMAILS is a
// comma-separated list; the email comes from the verified session.
import type { SignedInUser } from "@/lib/supabase/server";

export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdmin(user: SignedInUser | null): boolean {
  const email = user?.email?.trim().toLowerCase();
  if (!email) return false;
  return adminEmails().includes(email);
}
