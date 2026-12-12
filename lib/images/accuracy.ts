// Server-only: the Image Refinery's one-time acknowledgement ("Edited
// photos must accurately show the property"), recorded on the profile with
// a timestamp (supabase/image_refinery.sql), like the terms acceptance.
import { NextResponse } from "next/server";
import { supabaseRest } from "@/lib/cleaning/supabase";

export const ACCURACY_NOTICE =
  "Edited photos must accurately show the property. Airbnb requires listing photos to represent the space truthfully. Don't use edits that hide damage or add features that aren't there.";

export async function photoAccuracyAcceptedAt(userId: string): Promise<string | null> {
  const res = await supabaseRest(`profiles?id=eq.${userId}&select=photo_accuracy_accepted_at`, { method: "GET" });
  const rows = (await res.json()) as { photo_accuracy_accepted_at: string | null }[];
  return rows[0]?.photo_accuracy_accepted_at ?? null;
}

export async function acceptPhotoAccuracy(userId: string): Promise<string> {
  const res = await supabaseRest("rpc/accept_photo_accuracy", { method: "POST", body: JSON.stringify({ p_user_id: userId }) });
  return (await res.json()) as string;
}

// The enhance routes' check: a 403 until the host has ticked the notice.
export async function requirePhotoAccuracy(userId: string): Promise<NextResponse | null> {
  if (await photoAccuracyAcceptedAt(userId)) return null;
  return NextResponse.json(
    { error: "Please read and tick the photo accuracy notice before enhancing photos.", code: "accuracy_required" },
    { status: 403 }
  );
}
