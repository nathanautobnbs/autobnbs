"use client";

// Two-step verification (Supabase TOTP MFA): an authenticator app code at
// login once a host turns it on in Account settings. Admins must have it
// (lib/admin.ts). The middleware sends a session that still needs its code
// to /verify-2fa, and the database refuses such a session for anyone who
// has it on (supabase/mfa.sql).
import { browserSupabase } from "./browser";

export type MfaFactor = { id: string; friendlyName: string | null; createdAt: string };

// The host's working authenticator, if they have one.
export async function verifiedFactor(): Promise<MfaFactor | null> {
  const { data, error } = await browserSupabase().auth.mfa.listFactors();
  if (error) throw error;
  const f = data.totp.find((x) => x.status === "verified");
  return f ? { id: f.id, friendlyName: f.friendly_name ?? null, createdAt: f.created_at } : null;
}

// Signed in with the password but still owes a code.
export async function needsCode(): Promise<boolean> {
  const { data, error } = await browserSupabase().auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) return false;
  return data.currentLevel === "aal1" && data.nextLevel === "aal2";
}

// Checks a 6-digit code against the host's authenticator.
export async function verifyCode(code: string): Promise<void> {
  const factor = await verifiedFactor();
  if (!factor) throw new Error("Two-step verification isn't set up on this account.");
  const { error } = await browserSupabase().auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.replace(/\s+/g, "") });
  if (error) {
    if (error.code === "mfa_verification_failed" || /invalid/i.test(error.message)) throw new Error("That code isn't right. Check your authenticator app and try again.");
    if (error.status === 429) throw new Error("Too many tries. Please wait a minute and try again.");
    throw new Error(error.message || "Couldn't check the code. Please try again.");
  }
}

// Starts setting it up: a QR code (SVG data URL) and the secret to type in
// instead. Any half-finished setup is cleared first.
export async function startEnrolment(): Promise<{ factorId: string; qrCode: string; secret: string }> {
  const db = browserSupabase();
  const { data: list } = await db.auth.mfa.listFactors();
  for (const f of list?.all ?? []) {
    if (f.status !== "verified") await db.auth.mfa.unenroll({ factorId: f.id }).catch(() => {});
  }
  const { data, error } = await db.auth.mfa.enroll({ factorType: "totp", friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}` });
  if (error || !data) throw new Error(error?.message || "Couldn't start setting up two-step verification.");
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

// Finishes setting it up with the first code from the app.
export async function finishEnrolment(factorId: string, code: string): Promise<void> {
  const { error } = await browserSupabase().auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s+/g, "") });
  if (error) throw new Error(/invalid/i.test(error.message) ? "That code isn't right. Check the time on your phone and try the newest code." : error.message);
}

// Turns it off (needs a session that already passed the code).
export async function turnOff(factorId: string): Promise<void> {
  const { error } = await browserSupabase().auth.mfa.unenroll({ factorId });
  if (error) throw new Error(error.message || "Couldn't turn off two-step verification.");
}
