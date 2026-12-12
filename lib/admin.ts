// Server-only: who can open the admin pages (/admin/…). ADMIN_EMAILS is a
// comma-separated list; the email comes from the verified session. Admins
// must use two-step verification: without it the admin pages send them to
// set it up first, and the admin API refuses.
import { serverSupabase, type SignedInUser } from "@/lib/supabase/server";

export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function isAdminEmail(user: SignedInUser | null): boolean {
  const email = user?.email?.trim().toLowerCase();
  if (!email) return false;
  return adminEmails().includes(email);
}

// For page titles only (cheap, from the session): an admin who passed
// two-step verification. Access itself goes through adminAccess.
export function isAdmin(user: SignedInUser | null): boolean {
  return isAdminEmail(user) && user!.aal === "aal2";
}

// "ok", "setup_2fa" (an admin without two-step verification on, or this
// session hasn't passed it) or "no" (not an admin: a 404). The authenticator
// is checked live with Supabase, since the session cookie still lists one
// for a while after it's turned off.
export async function adminAccess(user: SignedInUser | null): Promise<"ok" | "setup_2fa" | "no"> {
  if (!isAdminEmail(user)) return "no";
  if (user!.aal !== "aal2") return "setup_2fa";
  const { data, error } = await serverSupabase().auth.getUser();
  const live = !error && !!data.user?.factors?.some((f) => f.status === "verified");
  return live ? "ok" : "setup_2fa";
}

// Where an admin sets up two-step verification before using /admin.
export const ADMIN_2FA_SETUP_PATH = "/dashboard/account?setup2fa=admin#two-step";
