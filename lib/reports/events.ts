// Server-only: records something the Reports page counts that no other
// table records per property (see supabase/reports.sql report_events).
// Never fails the request it's called from.
import { supabaseRest } from "@/lib/cleaning/supabase";
import { ownedPropertyName } from "@/lib/activity/record";

export async function recordReportEvent(userId: string, propertyId: unknown, kind: "photo_enhanced"): Promise<void> {
  try {
    if (typeof propertyId !== "string" || !(await ownedPropertyName(userId, propertyId))) return;
    await supabaseRest("report_events", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ user_id: userId, property_id: propertyId, kind }),
    });
  } catch (err) {
    console.error("Recording a report event failed:", err instanceof Error ? err.message : err);
  }
}
